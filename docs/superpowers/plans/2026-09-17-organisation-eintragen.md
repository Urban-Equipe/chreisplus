# Organisation eintragen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let someone speaking for an organisation request harvesting via a collapsed form on `/de/quellen/`, stored as `meldungen.typ=organisation` with the same relay, mail, and status path as Korrektur/Quelle.

**Architecture:** Extend the existing Meldung union and PocketBase `meldungen` collection. The public form POSTs to `/de/meldung/senden/`. Cards on Quellenverzeichnis still come only from Quellregister YAML after a human adds a source. Spielregeln copy lives on `/de/rechtliches/#spielregeln`.

**Tech Stack:** Astro 7, TypeScript, Vitest, PocketBase 0.40.2 JS migrations, existing Infomaniak SMTP adapter.

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-17-organisation-eintragen-design.md`.
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- Do not change the Python pipeline.
- Do not move Korrekturhinweis or `/de/quelle-melden/`.
- Do not auto-create YAML or organisation JSON.
- Public form still rejects `typ: einzelerfassung`.
- Moderation mail must never contain the submitter email address.
- PocketBase bool `required` means “must be true”: do not set it on the new consent fields.
- German UI only. No Captcha, cookies, or foreign form hosts.
- Do not modify or commit unrelated dirty files (`.impeccable/`, `DESIGN.md`).

---

## File Map

- `core/web/src/lib/meldung/types.ts` — `MeldungTyp` + organisation union member
- `core/web/src/lib/meldung/validate.ts` — organisation branch; consent must be exact `true`
- `core/web/test/meldung-validate.test.ts` — accept/reject matrix
- `core/web/src/lib/meldung/mail.ts` — third `moderationMailBody` branch
- `core/web/test/meldung-mail.test.ts` — org fields, no email leak
- `core/web/test/meldung-submit.test.ts` — create payload; no `setPriorisiert`
- `core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js` — additive fields + `typ` value
- `core/web/test/meldung-organisation-migration.test.ts` — source-level migration contract
- `core/pocketbase/README.md` — document `organisation` typ
- `core/web/src/components/OrganisationEintragenForm.astro` — fields, honeypot, POST
- `core/web/src/styles/meldung.css` — text inputs + consent row + 44px-equivalent
- `core/web/src/styles/quellen.css` — closed `<details>` summary target
- `core/web/src/pages/de/quellen/index.astro` — details above cards/empty state
- `core/web/src/pages/de/rechtliches/index.astro` — `#spielregeln` section
- `core/web/test/public-forms.test.ts` — mini build: form + Spielregeln
- `core/web/test/build-beispiel.test.ts` — form sits above the card list
- `core/web/test/touch-targets.test.ts` — summary and consent min-height

---

### Task 1: Validate organisation payloads

**Files:**
- Modify: `core/web/src/lib/meldung/types.ts`
- Modify: `core/web/src/lib/meldung/validate.ts`
- Modify: `core/web/test/meldung-validate.test.ts`

**Interfaces:**
- Consumes: existing `MeldungFormFields`, `isEmail` / `isHttpUrl` helpers in `validate.ts`
- Produces:
  - `export type MeldungTyp = "korrektur" | "quelle" | "einzelerfassung" | "organisation"`
  - Organisation member of `ValidatedMeldung`:
    `{ typ: "organisation"; organisation_name: string; quelle_url: string; kontakt_name: string; kontakt: string; freitext: string | null; einwilligung_erfassung: true; einwilligung_spielregeln: true }`
  - `MAX_LENGTHS.organisation_name = 500`, `MAX_LENGTHS.kontakt_name = 200`
  - Consent accepted only when the posted string is exactly `true`

- [ ] **Step 1: Write the failing tests**

Append to `core/web/test/meldung-validate.test.ts`:

```ts
function validOrganisationFields(): Record<string, string> {
  return {
    typ: "organisation",
    organisation_name: "Quartierverein Beispiel",
    quelle_url: "https://example.org/verein",
    kontakt_name: "Alex Muster",
    kontakt: "alex@example.org",
    einwilligung_erfassung: "true",
    einwilligung_spielregeln: "true",
  };
}

it("accepts a minimal organisation payload", () => {
  const result = validateMeldungForm(validOrganisationFields());
  expect(result.ok).toBe(true);
  if (result.ok && result.value.typ === "organisation") {
    expect(result.value.organisation_name).toBe("Quartierverein Beispiel");
    expect(result.value.quelle_url).toBe("https://example.org/verein");
    expect(result.value.kontakt_name).toBe("Alex Muster");
    expect(result.value.kontakt).toBe("alex@example.org");
    expect(result.value.freitext).toBeNull();
    expect(result.value.einwilligung_erfassung).toBe(true);
    expect(result.value.einwilligung_spielregeln).toBe(true);
  }
});

it("trims organisation fields and keeps optional freitext", () => {
  const result = validateMeldungForm({
    ...validOrganisationFields(),
    organisation_name: "  Quartierverein Beispiel  ",
    kontakt_name: "  Alex Muster  ",
    freitext: "Werkstatt und Treff",
  });
  expect(result.ok).toBe(true);
  if (result.ok && result.value.typ === "organisation") {
    expect(result.value.organisation_name).toBe("Quartierverein Beispiel");
    expect(result.value.kontakt_name).toBe("Alex Muster");
    expect(result.value.freitext).toBe("Werkstatt und Treff");
  }
});

it("rejects organisation without name, website, contact, or consents", () => {
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      organisation_name: " ",
    }).ok,
  ).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      quelle_url: "ftp://example.org/verein",
    }).ok,
  ).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      kontakt_name: "",
    }).ok,
  ).toBe(false);
  const { kontakt: _kontakt, ...withoutEmail } = validOrganisationFields();
  expect(validateMeldungForm(withoutEmail).ok).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      einwilligung_erfassung: "on",
    }).ok,
  ).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      einwilligung_spielregeln: "1",
    }).ok,
  ).toBe(false);
  const { einwilligung_erfassung: _e, ...withoutErfassung } =
    validOrganisationFields();
  expect(validateMeldungForm(withoutErfassung).ok).toBe(false);
});

it("rejects oversized organisation_name, kontakt_name, and freitext", () => {
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      organisation_name: "O".repeat(501),
    }).ok,
  ).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      organisation_name: "O".repeat(500),
    }).ok,
  ).toBe(true);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      kontakt_name: "N".repeat(201),
    }).ok,
  ).toBe(false);
  expect(
    validateMeldungForm({
      ...validOrganisationFields(),
      freitext: "x".repeat(2001),
    }).ok,
  ).toBe(false);
});
```

Keep the existing `rejects einzelerfassung from public form` test.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/meldung-validate.test.ts`

Expected: FAIL — organisation cases are still `typ` errors / missing fields on the union.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/meldung/types.ts`, change:

```ts
export type MeldungTyp =
  | "korrektur"
  | "quelle"
  | "einzelerfassung"
  | "organisation";
```

Add this union member to `ValidatedMeldung`:

```ts
  | {
      typ: "organisation";
      organisation_name: string;
      quelle_url: string;
      kontakt_name: string;
      kontakt: string;
      freitext: string | null;
      einwilligung_erfassung: true;
      einwilligung_spielregeln: true;
    };
```

In `core/web/src/lib/meldung/validate.ts`, extend `MAX_LENGTHS`:

```ts
export const MAX_LENGTHS = {
  freitext: 2000,
  context: 500,
  quelle_url: 2000,
  kontakt: 254,
  organisation_name: 500,
  kontakt_name: 200,
} as const;
```

Update the comment above `MAX_LENGTHS` so it also names `core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js`.

Add helpers next to `isHttpUrl`:

```ts
function isConsentTrue(raw: string | undefined): boolean {
  return raw?.trim() === "true";
}
```

Before the final `return { ok: false, error: "typ" }`, add:

```ts
  if (typ === "organisation") {
    const organisation_name = fields.organisation_name?.trim() ?? "";
    const quelle_url = fields.quelle_url?.trim() ?? "";
    const kontakt_name = fields.kontakt_name?.trim() ?? "";
    if (!organisation_name || organisation_name.length > MAX_LENGTHS.organisation_name) {
      return { ok: false, error: "organisation_name" };
    }
    if (quelle_url.length > MAX_LENGTHS.quelle_url || !isHttpUrl(quelle_url)) {
      return { ok: false, error: "quelle_url" };
    }
    if (!kontakt_name || kontakt_name.length > MAX_LENGTHS.kontakt_name) {
      return { ok: false, error: "kontakt_name" };
    }
    if (kontaktRaw === null) {
      return { ok: false, error: "kontakt" };
    }
    if (!isConsentTrue(fields.einwilligung_erfassung)) {
      return { ok: false, error: "einwilligung_erfassung" };
    }
    if (!isConsentTrue(fields.einwilligung_spielregeln)) {
      return { ok: false, error: "einwilligung_spielregeln" };
    }
    return {
      ok: true,
      value: {
        typ: "organisation",
        organisation_name,
        quelle_url,
        kontakt_name,
        kontakt: kontaktRaw,
        freitext,
        einwilligung_erfassung: true,
        einwilligung_spielregeln: true,
      },
    };
  }
```

Do not change korrektur/quelle rules: omitted `kontakt` remains allowed for those typs.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/meldung-validate.test.ts`

Expected: PASS. (`npm run typecheck` may still pass because `moderationMailBody`’s else branch can treat organisation as sharing `quelle_url`; do not rely on that — Task 2 adds the org mail contract.)

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/types.ts core/web/src/lib/meldung/validate.ts core/web/test/meldung-validate.test.ts
git commit -m "feat(web): validate organisation self-registration payloads"
```

---

### Task 2: Organisation moderation mail

**Files:**
- Modify: `core/web/src/lib/meldung/mail.ts`
- Modify: `core/web/test/meldung-mail.test.ts`

**Interfaces:**
- Consumes: `ValidatedMeldung` organisation member from Task 1
- Produces: `moderationMailBody` subject `Neue Meldung: organisation`; text includes Organisationsname, Website, Kontaktperson, Ergänzung, both consent lines, `Kontakt: vorhanden`, Admin URL; never the email address

- [ ] **Step 1: Write the failing test**

Add to `core/web/test/meldung-mail.test.ts`:

```ts
  it("lists organisation fields without leaking the email", () => {
    const { subject, text } = moderationMailBody(
      {
        typ: "organisation",
        organisation_name: "Quartierverein Beispiel",
        quelle_url: "https://example.org/verein",
        kontakt_name: "Alex Muster",
        kontakt: "alex@example.org",
        freitext: "Werkstatt und Treff",
        einwilligung_erfassung: true,
        einwilligung_spielregeln: true,
      },
      "https://atlas.example/pb/_/",
    );
    expect(subject).toBe("Neue Meldung: organisation");
    expect(text).toContain("Typ: organisation");
    expect(text).toContain("Organisationsname: Quartierverein Beispiel");
    expect(text).toContain("Website: https://example.org/verein");
    expect(text).toContain("Kontaktperson: Alex Muster");
    expect(text).toContain("Ergänzung: Werkstatt und Treff");
    expect(text).toContain("Einwilligung Erfassung: true");
    expect(text).toContain("Einwilligung Spielregeln: true");
    expect(text).toContain("Kontakt: vorhanden");
    expect(text).toContain("https://atlas.example/pb/_/");
    expect(text).not.toContain("alex@example.org");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/meldung-mail.test.ts`

Expected: FAIL — current else-branch mail is the quelle template (no Organisationsname / consent lines).

- [ ] **Step 3: Write minimal implementation**

Replace the korrektur/else ternary in `moderationMailBody` with three branches. Keep `formatOptionalField` and `formatKontakt`. Organisation branch:

```ts
  if (meldung.typ === "organisation") {
    return {
      subject: `Neue Meldung: ${meldung.typ}`,
      text: [
        `Typ: ${meldung.typ}`,
        `Organisationsname: ${meldung.organisation_name}`,
        `Website: ${meldung.quelle_url}`,
        `Kontaktperson: ${meldung.kontakt_name}`,
        formatOptionalField("Ergänzung", meldung.freitext),
        "Einwilligung Erfassung: true",
        "Einwilligung Spielregeln: true",
        formatKontakt(meldung.kontakt),
        "",
        `Admin: ${adminUrl}`,
      ].join("\n"),
    };
  }
```

Keep the existing korrektur and quelle line arrays. After the organisation and korrektur returns, the remaining branch is quelle.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/meldung-mail.test.ts`

Expected: PASS, including the existing “mentions typ and admin URL” and “reports kontakt presence” tests.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/meldung/mail.ts core/web/test/meldung-mail.test.ts
git commit -m "feat(web): include organisation fields in moderation mail"
```

---

### Task 3: Relay stores organisation without prioritising

**Files:**
- Modify: `core/web/test/meldung-submit.test.ts`
- Modify: `core/web/src/lib/meldung/handle-submit.ts` only if the create spread is insufficient (it should already pass `...meldung`)

**Interfaces:**
- Consumes: `validateMeldungForm` organisation result from Task 1; `handleMeldungSubmit` from `core/web/src/lib/meldung/handle-submit.ts`
- Produces: `deps.pb.create` called with organisation fields, `status: "eingereicht"`, `priorisiert: false`, `eingegangen_am` ISO from `nowMs`; `setPriorisiert` not called; mail still best-effort

- [ ] **Step 1: Write the failing test**

Add to `core/web/test/meldung-submit.test.ts` (next to `validQuelleFields`):

```ts
function validOrganisationFields(): Record<string, string> {
  return {
    typ: "organisation",
    organisation_name: "Quartierverein Beispiel",
    quelle_url: "https://example.org/verein",
    kontakt_name: "Alex Muster",
    kontakt: "alex@example.org",
    einwilligung_erfassung: "true",
    einwilligung_spielregeln: "true",
  };
}
```

Add this test inside `describe("handleMeldungSubmit"`):

```ts
  it("stores an organisation request without touching priorisiert", async () => {
    const deps = createSubmitDeps();

    const result = await handleMeldungSubmit(
      {
        fields: validOrganisationFields(),
        ip: "192.0.2.10",
        base: "/atlas",
      },
      deps,
    );

    expect(result).toEqual(DANKE);
    expect(deps.pb.create).toHaveBeenCalledWith({
      typ: "organisation",
      organisation_name: "Quartierverein Beispiel",
      quelle_url: "https://example.org/verein",
      kontakt_name: "Alex Muster",
      kontakt: "alex@example.org",
      freitext: null,
      einwilligung_erfassung: true,
      einwilligung_spielregeln: true,
      status: "eingereicht",
      priorisiert: false,
      eingegangen_am: "2026-09-07T12:34:56.000Z",
    });
    expect(deps.pb.listNichtMehrNonAbgelehnt).not.toHaveBeenCalled();
    expect(deps.pb.setPriorisiert).not.toHaveBeenCalled();
    expect(deps.mail.sendModerationNotify).toHaveBeenCalledWith({
      subject: "Neue Meldung: organisation",
      text: expect.stringContaining("Quartierverein Beispiel"),
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/meldung-submit.test.ts`

Expected: FAIL until Task 1 is present (if running the plan in order, this should already almost pass). If it fails because `handleMeldungSubmit` strips unknown keys, add an explicit organisation create payload in the relay. If it already passes, do not change `handle-submit.ts`.

- [ ] **Step 3: Write minimal implementation (only if Step 2 failed)**

`handleMeldungSubmit` must keep:

```ts
  const created = await deps.pb.create({
    ...meldung,
    status: "eingereicht",
    priorisiert: false,
    eingegangen_am: new Date(nowMs).toISOString(),
  });
```

The `priorisiert` block must remain gated with `meldung.typ === "korrektur" && meldung.kategorie === "nicht_mehr"`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/meldung-submit.test.ts`

Expected: PASS, including honeypot, rate-limit, and nicht_mehr priority tests.

- [ ] **Step 5: Commit**

```bash
git add core/web/test/meldung-submit.test.ts core/web/src/lib/meldung/handle-submit.ts
git commit -m "test(web): store organisation Meldungen without priority"
```

If `handle-submit.ts` was unchanged, omit it from `git add`.

---

### Task 4: PocketBase additive migration

**Files:**
- Create: `core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js`
- Create: `core/web/test/meldung-organisation-migration.test.ts`
- Modify: `core/pocketbase/README.md`

**Interfaces:**
- Consumes: existing collection `meldungen` from `1788786721_meldungen.js`; PocketBase 0.40.2 JSVM `app.findCollectionByNameOrId`, `collection.fields.getByName`, `collection.fields.add`, `new TextField`, `new BoolField`
- Produces: `typ` values `korrektur | quelle | einzelerfassung | organisation`; fields `organisation_name` (text max 500), `kontakt_name` (text max 200), `einwilligung_erfassung` (bool), `einwilligung_spielregeln` (bool); no bool `required`; collection rules unchanged

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/meldung-organisation-migration.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const MIGRATION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_migrations",
  "1789646400_meldungen_organisation.js",
);

const migrationSource = readFileSync(MIGRATION_PATH, "utf8");

describe("1789646400_meldungen_organisation.js", () => {
  it("adds organisation to typ and the four new fields", () => {
    expect(migrationSource).toContain('findCollectionByNameOrId("meldungen")');
    expect(migrationSource).toContain('"organisation"');
    expect(migrationSource).toContain("organisation_name");
    expect(migrationSource).toContain("kontakt_name");
    expect(migrationSource).toContain("einwilligung_erfassung");
    expect(migrationSource).toContain("einwilligung_spielregeln");
    expect(migrationSource).toContain("new TextField");
    expect(migrationSource).toContain("new BoolField");
    expect(migrationSource).toMatch(/organisation_name[\s\S]*max:\s*500/);
    expect(migrationSource).toMatch(/kontakt_name[\s\S]*max:\s*200/);
  });

  it("does not mark consent booleans required", () => {
    expect(migrationSource).not.toMatch(
      /einwilligung_erfassung[\s\S]{0,120}required:\s*true/,
    );
    expect(migrationSource).not.toMatch(
      /einwilligung_spielregeln[\s\S]{0,120}required:\s*true/,
    );
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/meldung-organisation-migration.test.ts`

Expected: FAIL — `ENOENT` for the migration file.

- [ ] **Step 3: Write the migration and README note**

Create `core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js`:

```js
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId("meldungen");
    const typField = collection.fields.getByName("typ");
    typField.values = [
      "korrektur",
      "quelle",
      "einzelerfassung",
      "organisation",
    ];

    collection.fields.add(
      new TextField({
        name: "organisation_name",
        max: 500,
      }),
    );
    collection.fields.add(
      new TextField({
        name: "kontakt_name",
        max: 200,
      }),
    );
    collection.fields.add(
      new BoolField({
        name: "einwilligung_erfassung",
      }),
    );
    collection.fields.add(
      new BoolField({
        name: "einwilligung_spielregeln",
      }),
    );

    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("meldungen");
    const typField = collection.fields.getByName("typ");
    typField.values = ["korrektur", "quelle", "einzelerfassung"];
    collection.fields.removeByName("organisation_name");
    collection.fields.removeByName("kontakt_name");
    collection.fields.removeByName("einwilligung_erfassung");
    collection.fields.removeByName("einwilligung_spielregeln");
    app.save(collection);
  },
);
```

In `core/pocketbase/README.md`, after the sentence that `einzelerfassung` is reserved and its public UI is deferred, add:

```
Public `typ` values that the relay accepts are `korrektur`, `quelle`, and
`organisation`. `organisation` is a self-registration request (name, website,
contact person, optional description, two consent booleans). Confirming it
does not create Quellregister YAML; an operator adds that by hand.
```

Do not change hook files: `kontakt` clearing and `priorisiert` stay as they are. `kontakt_name` is not cleared.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/meldung-organisation-migration.test.ts test/meldung-hook-parity.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_migrations/1789646400_meldungen_organisation.js core/web/test/meldung-organisation-migration.test.ts core/pocketbase/README.md
git commit -m "feat(pb): add organisation fields to meldungen"
```

---

### Task 5: Form on Quellenverzeichnis and Spielregeln on Rechtliches

**Files:**
- Create: `core/web/src/components/OrganisationEintragenForm.astro`
- Modify: `core/web/src/pages/de/quellen/index.astro`
- Modify: `core/web/src/pages/de/rechtliches/index.astro`
- Modify: `core/web/src/styles/meldung.css`
- Modify: `core/web/src/styles/quellen.css`
- Modify: `core/web/test/public-forms.test.ts`
- Modify: `core/web/test/build-beispiel.test.ts`
- Modify: `core/web/test/touch-targets.test.ts`

**Interfaces:**
- Consumes: `base` string (Astro `BASE_URL`); POST `{base}de/meldung/senden/`; Spielregeln href `{base}de/rechtliches/#spielregeln`
- Produces: closed `<details id="organisation-eintragen">` after the intro and before the card list or empty sentence; checkbox `value="true"`; Rechtliches `<section id="spielregeln">` with the six spec paragraphs plus back-link

- [ ] **Step 1: Write the failing tests**

In `core/web/test/public-forms.test.ts`, inside the existing `quellen` block (after the intro/empty assertions, before the footer href), add:

```ts
    const introAt = quellen.indexOf(
      "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
    );
    const detailsAt = quellen.indexOf('id="organisation-eintragen"');
    const emptyAt = quellen.indexOf(
      "Zurzeit sind keine aktiven Quellen eingetragen.",
    );
    expect(detailsAt).toBeGreaterThan(introAt);
    expect(emptyAt).toBeGreaterThan(detailsAt);
    expect(quellen).toContain("<details");
    expect(quellen).not.toMatch(
      /<details[^>]*id="organisation-eintragen"[^>]*\sopen/,
    );
    expect(quellen).toContain("Organisation eintragen?");
    expect(quellen).toContain(
      "Du sprichst für eine Organisation, die noch fehlt? Wir prüfen die Anfrage. Die Organisation erscheint erst, wenn wir sie aufnehmen.",
    );
    expect(quellen).toContain('name="typ" value="organisation"');
    expect(quellen).toContain('name="organisation_name"');
    expect(quellen).toContain('name="quelle_url"');
    expect(quellen).toContain('name="kontakt_name"');
    expect(quellen).toContain('name="kontakt"');
    expect(quellen).toContain('name="freitext"');
    expect(quellen).toContain('name="einwilligung_erfassung"');
    expect(quellen).toContain('name="einwilligung_spielregeln"');
    expect(quellen).toContain('value="true"');
    expect(quellen).toContain("required");
    expect(quellen).toContain('href="/de/rechtliches/#spielregeln"');
    expect(quellen).toContain('name="firma"');
    expect(quellen).toContain('action="/de/meldung/senden/"');
    expect(quellen).toContain("Nur für Rückfragen zu dieser Anfrage.");
    expect(quellen).toContain(
      "Ich bin einverstanden, dass Chreis+ die angegebene Website erfasst und daraus Einträge veröffentlicht.",
    );
    expect(quellen).toContain("Ich stimme den");
    expect(quellen).toContain("Spielregeln");
```

In the existing `rechtliches` block of the same file, add:

```ts
    expect(rechtliches).toContain('id="spielregeln"');
    expect(rechtliches).toContain("<h2>Spielregeln</h2>");
    expect(rechtliches).toContain(
      "Chreis+ sammelt öffentlich zugängliche Angaben zu Treffpunkten, Aktivitäten und Ressourcen und veröffentlicht sie als Verzeichnis.",
    );
    expect(rechtliches).toContain(
      "Wer eine Organisation einträgt, erklärt, für sie sprechen zu dürfen, und stimmt zu, dass Chreis+ die angegebene Website abruft und abgeleitete Einträge öffentlich zeigt.",
    );
    expect(rechtliches).toContain(
      "Veröffentlichte Daten stehen unter CC BY-SA 4.0. Details:",
    );
    expect(rechtliches).toContain("Ursprungstexte und Bilder der Quelle sind davon nicht automatisch erfasst.");
    expect(rechtliches).toContain(
      "Anfragen werden geprüft. Eine Aufnahme ist nicht garantiert.",
    );
    expect(rechtliches).toContain(
      "Kontaktangaben dienen nur dieser Anfrage und werden nach Abschluss oder Ablehnung gelöscht.",
    );
    expect(rechtliches).toContain("Kein Konto, kein Login.");
    expect(rechtliches).toContain('href="/de/open-data/"');
    expect(rechtliches).toContain('href="/de/quellen/#organisation-eintragen"');
```

Keep `not.toContain("Datenschutzerklärung")` and `not.toContain("Impressum")`.

In `core/web/test/build-beispiel.test.ts`, after reading `quellenHtml` and before slicing `cardList`, add:

```ts
      const introAt = quellenHtml.indexOf(
        "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
      );
      const detailsAt = quellenHtml.indexOf('id="organisation-eintragen"');
      const listAt = quellenHtml.indexOf('<ul class="quellen-liste">');
      expect(detailsAt).toBeGreaterThan(introAt);
      expect(listAt).toBeGreaterThan(detailsAt);
      expect(quellenHtml).toContain('name="typ" value="organisation"');
      expect(quellenHtml).not.toMatch(
        /<details[^>]*id="organisation-eintragen"[^>]*\sopen/,
      );
```

The existing cardList adapter/licence assertions must keep using the slice inside `<ul class="quellen-liste">` so form copy cannot trip them.

In `core/web/test/touch-targets.test.ts`, in the first test after the existing quellen assertion, add:

```ts
    const meldungCss = readCss("meldung.css");
    expect(quellenCss).toMatch(
      /\.quellen-eintragen > summary\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(meldungCss).toMatch(
      /\.meldung-consent\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(meldungCss).toMatch(
      /input\[type="text"\][^}]*min-height:\s*2\.75rem/s,
    );
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/public-forms.test.ts test/touch-targets.test.ts`

Expected: FAIL — no `organisation-eintragen` details, no Spielregeln section, CSS selectors missing.

(`build-beispiel.test.ts` only runs when `CHREISPLUS_BEISPIEL_BUILD` is set; do not fail the task on that locally unless the env is present.)

- [ ] **Step 3: Write minimal implementation**

Create `core/web/src/components/OrganisationEintragenForm.astro`:

```astro
---
import "../styles/meldung.css";

interface Props {
  base: string;
}

const { base } = Astro.props;
---

<p>
  Du sprichst für eine Organisation, die noch fehlt? Wir prüfen die Anfrage.
  Die Organisation erscheint erst, wenn wir sie aufnehmen.
</p>
<form class="meldung-form" method="post" action={`${base}de/meldung/senden/`}>
  <input type="hidden" name="typ" value="organisation">

  <label for="org-name">Organisationsname</label>
  <input id="org-name" name="organisation_name" type="text" required maxlength="500">

  <label for="org-url">Website</label>
  <input id="org-url" name="quelle_url" type="url" required maxlength="2000">

  <label for="org-kontakt-name">Name der Kontaktperson</label>
  <input
    id="org-kontakt-name"
    name="kontakt_name"
    type="text"
    required
    maxlength="200"
  >

  <label for="org-kontakt">E-Mail der Kontaktperson</label>
  <input id="org-kontakt" name="kontakt" type="email" required maxlength="254">
  <p>Nur für Rückfragen zu dieser Anfrage.</p>

  <label for="org-freitext">Kurzbeschreibung der Tätigkeiten (optional)</label>
  <textarea id="org-freitext" name="freitext" rows="5" maxlength="2000"></textarea>

  <div class="meldung-consent">
    <input
      id="org-erfassung"
      name="einwilligung_erfassung"
      type="checkbox"
      value="true"
      required
    >
    <label for="org-erfassung">
      Ich bin einverstanden, dass Chreis+ die angegebene Website erfasst und
      daraus Einträge veröffentlicht.
    </label>
  </div>

  <div class="meldung-consent">
    <input
      id="org-spielregeln"
      name="einwilligung_spielregeln"
      type="checkbox"
      value="true"
      required
    >
    <label for="org-spielregeln">
      Ich stimme den{" "}
      <a href={`${base}de/rechtliches/#spielregeln`}>Spielregeln</a>
      {" "}zu.
    </label>
  </div>

  <div class="meldung-hp" aria-hidden="true">
    <label for="org-firma">Firma</label>
    <input
      id="org-firma"
      name="firma"
      type="text"
      tabindex="-1"
      autocomplete="off"
    >
  </div>

  <button type="submit">Absenden</button>
</form>
```

In `core/web/src/pages/de/quellen/index.astro`, import the component and place it after the intro:

```astro
import OrganisationEintragenForm from "../../../components/OrganisationEintragenForm.astro";
```

```astro
      <h1>Quellenverzeichnis</h1>
      <p>{QUELLEN_INTRO}</p>
      <details class="quellen-eintragen" id="organisation-eintragen">
        <summary>Organisation eintragen?</summary>
        <OrganisationEintragenForm base={base} />
      </details>
      {cards.length === 0 ? (
        <p>{QUELLEN_EMPTY}</p>
      ) : (
        <ul class="quellen-liste">
          {cards.map((model) => (
            <QuelleOrgCard model={model} />
          ))}
        </ul>
      )}
```

Do not add `open` on `<details>`. Do not add a script.

Append to `core/web/src/styles/quellen.css`:

```css
.quellen-eintragen {
  margin-block: 1.5rem 0;
}

.quellen-eintragen > summary {
  align-items: center;
  cursor: pointer;
  display: flex;
  font-weight: 900;
  min-height: 2.75rem;
}

.quellen-eintragen > summary:focus-visible {
  outline: 3px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}
```

In `core/web/src/styles/meldung.css`, extend the existing input selector so text fields match email/url:

```css
.meldung-form textarea,
.meldung-form input[type="email"],
.meldung-form input[type="url"],
.meldung-form input[type="text"] {
```

Add after the button rules (before `.meldung-hp`):

```css
.meldung-consent {
  align-items: center;
  display: flex;
  gap: 0.5rem;
  margin-block: 0.5rem 1rem;
  min-height: 2.75rem;
}

.meldung-consent input[type="checkbox"] {
  flex: 0 0 auto;
  min-height: 1.25rem;
  min-width: 1.25rem;
}

.meldung-consent label {
  cursor: pointer;
}
```

In `core/web/src/pages/de/rechtliches/index.astro`, after the existing CC BY-SA paragraph and before `SiteFuss`, add:

```astro
      <section id="spielregeln">
        <h2>Spielregeln</h2>
        <p>
          Chreis+ sammelt öffentlich zugängliche Angaben zu Treffpunkten,
          Aktivitäten und Ressourcen und veröffentlicht sie als Verzeichnis.
        </p>
        <p>
          Wer eine Organisation einträgt, erklärt, für sie sprechen zu dürfen,
          und stimmt zu, dass Chreis+ die angegebene Website abruft und
          abgeleitete Einträge öffentlich zeigt.
        </p>
        <p>
          Veröffentlichte Daten stehen unter CC BY-SA 4.0. Details:
          <a href={`${base}de/open-data/`}>Open Data</a>. Ursprungstexte und
          Bilder der Quelle sind davon nicht automatisch erfasst.
        </p>
        <p>Anfragen werden geprüft. Eine Aufnahme ist nicht garantiert.</p>
        <p>
          Kontaktangaben dienen nur dieser Anfrage und werden nach Abschluss
          oder Ablehnung gelöscht.
        </p>
        <p>Kein Konto, kein Login.</p>
        <p>
          <a href={`${base}de/quellen/#organisation-eintragen`}>
            Organisation eintragen
          </a>
        </p>
      </section>
```

Astro may collapse whitespace in the third paragraph; if the public-forms assertion on `Ursprungstexte und Bilder der Quelle sind davon nicht automatisch erfasst.` fails because a newline split the sentence, put that sentence in its own `<p>` only if needed to match the spec strings — prefer one paragraph as specified and adjust the test to the rendered text if Biome/Astro wraps attributes, not the German wording.

- [ ] **Step 4: Run tests to verify they pass**

Run:

```
cd core/web && npm test -- test/public-forms.test.ts test/touch-targets.test.ts test/meldung-validate.test.ts test/meldung-mail.test.ts test/meldung-submit.test.ts test/meldung-organisation-migration.test.ts
```

Expected: PASS.

Then: `cd core/web && npm run typecheck`

Expected: PASS.

If `CHREISPLUS_BEISPIEL_BUILD` is available in CI, `test/build-beispiel.test.ts` must pass there with the new order assertions.

Confirm `/de/quelle-melden/` still contains `name="typ" value="quelle"` (already in `public-forms.test.ts`).

- [ ] **Step 5: Commit**

```bash
git add \
  core/web/src/components/OrganisationEintragenForm.astro \
  core/web/src/pages/de/quellen/index.astro \
  core/web/src/pages/de/rechtliches/index.astro \
  core/web/src/styles/meldung.css \
  core/web/src/styles/quellen.css \
  core/web/test/public-forms.test.ts \
  core/web/test/build-beispiel.test.ts \
  core/web/test/touch-targets.test.ts
git commit -m "feat(web): add organisation self-registration on Quellenverzeichnis"
```

---

## Self-review

**Spec coverage:**

| Spec section | Task |
|---|---|
| Goal / same write path | 1–3, 5 |
| Non-goals (other forms stay, no YAML apply) | 5 leaves quelle-melden/Korrektur; 4 does not write YAML |
| `typ: organisation` + fields + consents | 1, 4 |
| `kontakt` required only for this typ | 1 |
| Mail privacy + org lines | 2 |
| No `priorisiert` | 3 |
| Closed details above cards | 5 |
| Exact form copy | 5 |
| Spielregeln on Rechtliches | 5 |
| Acceptance tests §10 | 1, 2, 3, 5 |
| `core/` must not mention `instance-zuerich` | global; no new references |

**Placeholder scan:** none.

**Type consistency:** `organisation_name`, `kontakt_name`, `quelle_url`, `einwilligung_erfassung`, `einwilligung_spielregeln`, `typ: "organisation"`, migration filename `1789646400_meldungen_organisation.js`, details id `organisation-eintragen` used in page, Rechtliches back-link, and tests.
