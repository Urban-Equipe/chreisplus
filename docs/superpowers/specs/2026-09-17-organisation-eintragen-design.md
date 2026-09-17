# chreisplus — Organisation eintragen

Date: 2026-09-17  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Datenmodell → Organisation*; Architektur *Erfassung & Redaktion → PocketBase*; *Benachrichtigungen → Transaktionale Mails*  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) — *Organisation*; Meldung fields as extended here  
Amends: `docs/superpowers/specs/2026-09-07-block3-erfassung-design.md` (third public `typ` on `meldungen`; `kontakt` required for that typ only)  
Amends: `docs/superpowers/specs/2026-09-14-quellenverzeichnis-design.md` (a collapsed self-registration form above the card list; cards still come only from the Quellregister)  
Amends: `docs/superpowers/specs/2026-09-10-site-footer-design.md` / Rechtliches page (new **Spielregeln** section; no new footer link)

This spec is the implementation contract for **Organisation eintragen**: a self-registration form on the public Quellenverzeichnis so someone speaking for an organisation can ask Chreis+ to harvest their public website. The request is a Meldung. It does not become a directory card until a moderator confirms it and an operator adds a Quellregister YAML by hand.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not change the Python pipeline. Do not add a public Einzelerfassung form.

---

## 1. Goal

A person who speaks for an organisation that is not yet harvested can, without an account, submit name, website, contact person, optional activity description, and two mandatory consents. The submission follows the same write path as Korrekturhinweis and Quellenhinweis: same-origin POST → validation / honeypot / rate-limit → PocketBase `meldungen` with `status: eingereicht` → Infomaniak notify to `MODERATION_EMAIL` → `303` to the existing danke or fehler page. Status updates stay `eingereicht` → `bestaetigt` | `abgelehnt` → `erledigt`.

Success is the acceptance tests in §8, run offline in CI against `core/beispiel-stadt` (and the existing mini-instance form harness) with mocked PocketBase/SMTP.

## 2. Non-goals

- Moving Korrekturhinweis off detail pages
- Inlining or redirecting `/de/quelle-melden/` onto Quellenverzeichnis
- Auto-creating `quellen/*.yml`, organisation JSON, or canonical entities
- Organisation detail routes (`/de/organisation/…`)
- Opt-out / Abmeldung
- Public Einzelerfassung (`typ: einzelerfassung` stays reserved and rejected from the public form)
- Automated ack or outcome mail to the submitter
- Client-side “already listed” checks against the directory
- A new PocketBase collection
- Custom moderation UI (stock PocketBase Admin only)
- JavaScript to auto-open the `<details>` from a fragment
- English locale
- Captcha, cookies, foreign form hosts
- Changing Apache vs CC BY-SA 4.0, or relicensing source full texts and images

## 3. Decisions

| Topic | Choice |
|---|---|
| Who submits | Self-registration: someone speaking for the organisation |
| Placement | `/de/quellen/` only, above the card list (or empty-state sentence), after the intro |
| Chrome | Native `<details>` **closed** by default; no JS |
| Other forms | Unchanged (Korrektur on details; Quellenhinweis on `/de/quelle-melden/`) |
| Store | Existing `meldungen`; new `typ` value `organisation` |
| Website field | Reuse `quelle_url` |
| Description | Reuse `freitext` (optional) |
| Contact email | Existing `kontakt`, **required** for this typ |
| Contact name | New `kontakt_name`, required |
| Consents | New bools `einwilligung_erfassung` and `einwilligung_spielregeln`; both must be true |
| Platform rules | New **Spielregeln** section on `/de/rechtliches/#spielregeln`; checkbox links there |
| After confirm | Operator hand-adds Quellregister YAML (Block 1). No apply script |
| Mail | Same SMTP notify; email address never in the mail body |
| Results | Existing `/de/meldung/danke/` and `/de/meldung/fehler/` |
| Address | `du`, like the other public forms |

## 4. Architecture

```
Visitor /de/quellen/ → expands #organisation-eintragen → POST /de/meldung/senden/
  → honeypot (filled → danke, not stored)
  → rate-limit (fail → fehler)
  → validate (fail → fehler), including both consents === true and required contact
  → PocketBase meldungen (typ=organisation, status=eingereicht, priorisiert=false)
  → Infomaniak SMTP → MODERATION_EMAIL (best-effort; failure still danke)
  → 303 /de/meldung/danke/ | /de/meldung/fehler/

Moderator (PocketBase Admin /pb/_/)
  bestaetigt | abgelehnt
  on confirm: hand-edit quellen/*.yml via existing Block 1 flow; rebuild/publish as usual
  status → erledigt
  kontakt cleared on erledigt | abgelehnt (existing hook)
```

**Boundary:** form markup lives under `core/web/` (Quellenverzeichnis page + a dedicated Astro component). Validation, relay, mail, and PocketBase client stay in `core/web/src/lib/meldung/`. Collection changes live under `core/pocketbase/` as an additive migration. Python pipeline untouched. The Quellenverzeichnis card list remains build-time YAML as in the 2026-09-14 spec.

Units:

- `OrganisationEintragenForm.astro` — public fields, honeypot, POST target. Consumes `base`. Does not talk to PocketBase.
- `validateMeldungForm` — third union member `typ: "organisation"`. Public form still rejects `einzelerfassung`.
- `handleMeldungSubmit` — no `priorisiert` path for this typ. Create payload includes the new fields.
- `moderationMailBody` — third branch; no raw email.
- PocketBase migration — `typ` values gain `organisation`; four new fields.
- Rechtliches page — Spielregeln section.

## 5. PocketBase `meldungen`

Public clients still never list or read Meldungen. Only the relay creates; moderators use Admin.

Existing fields stay. Additive changes:

| Field | Type | Notes |
|---|---|---|
| `typ` | select | add `organisation` to `korrektur` \| `quelle` \| `einzelerfassung` |
| `organisation_name` | text, max 500 | required if `typ=organisation` |
| `quelle_url` | url | required if `typ=organisation` (same field as Quellenhinweis) |
| `kontakt_name` | text, max 200 | required if `typ=organisation` |
| `kontakt` | email | required if `typ=organisation`; still optional for korrektur/quelle; still cleared on `erledigt`/`abgelehnt` |
| `freitext` | text, max 2000 | optional activity description |
| `einwilligung_erfassung` | bool | must be true for this typ; store the value |
| `einwilligung_spielregeln` | bool | must be true for this typ; store the value |
| `status` | select | unchanged: `eingereicht` \| `bestaetigt` \| `abgelehnt` \| `erledigt` |
| `priorisiert` | bool | default false; organisation submissions never enter the `nicht_mehr` rule |
| `eingegangen_am` | date | set on create |

`kontakt_name` is **not** cleared on terminal status (it is not an email). The two consent booleans stay as the consent record.

Collection rules stay locked down (create/list/view/update/delete unset for public, as today).

## 6. Validation (relay)

`validateMeldungForm` gains a branch for `typ === "organisation"`. HTML `required` is not sufficient.

Accepted payload:

- `organisation_name`: non-empty after trim, length ≤ 500
- `quelle_url`: non-empty, `http:` or `https:` URL, length ≤ 2000 (existing `MAX_LENGTHS.quelle_url`)
- `kontakt_name`: non-empty after trim, length ≤ 200
- `kontakt`: required, valid email, length ≤ 254 (existing email check)
- `freitext`: optional; if present, length ≤ 2000
- `einwilligung_erfassung` and `einwilligung_spielregeln`: each must be the exact posted value `true` (checkbox `value="true"`). Missing, `on`, `1`, or empty → reject

Honeypot field remains `firma` (never stored). Rate-limit remains ~5 per hashed IP per 10 minutes. Generic fehler redirect on validation failure; do not leak which field failed.

`typ: einzelerfassung` remains rejected.

## 7. Public UI

### 7.1 Quellenverzeichnis `/de/quellen/`

Keep `h1`, intro sentence, empty-state sentence, and card list as in the Quellenverzeichnis spec. Insert the form **after** the intro `<p>` and **before** either the empty-state `<p>` or `<ul class="quellen-liste">`.

Markup: `<details id="organisation-eintragen">` without `open`. Summary text exactly:

`Organisation eintragen?`

Component (e.g. `OrganisationEintragenForm.astro`) inside the details. Progressive-enhancement POST to `{base}de/meldung/senden/`. Import existing `meldung.css`. No new typefaces, brand colours, third-party hosts, or motion beyond native details. Keyboard-usable, labeled controls. Submit hit area follows the site’s 44px-equivalent practice already used on Meldung forms.

Fragment `/de/quellen/#organisation-eintragen` may scroll to the summary. Do **not** add script to force `open`.

### 7.2 Form copy and fields (exact)

Lead-in, before the `<form>`:

`Du sprichst für eine Organisation, die noch fehlt? Wir prüfen die Anfrage. Die Organisation erscheint erst, wenn wir sie aufnehmen.`

Hidden: `typ` = `organisation`.

| Label (visible) | `name` | Control |
|---|---|---|
| Organisationsname | `organisation_name` | `text`, required |
| Website | `quelle_url` | `url`, required |
| Name der Kontaktperson | `kontakt_name` | `text`, required |
| E-Mail der Kontaktperson | `kontakt` | `email`, required |
| Kurzbeschreibung der Tätigkeiten (optional) | `freitext` | `textarea`, rows 5, maxlength 2000 |
| (checkbox, see below) | `einwilligung_erfassung` | checkbox, `value="true"`, required |
| (checkbox, see below) | `einwilligung_spielregeln` | checkbox, `value="true"`, required |

Under the email field, exactly:

`Nur für Rückfragen zu dieser Anfrage.`

Erfassung checkbox label, exactly:

`Ich bin einverstanden, dass Chreis+ die angegebene Website erfasst und daraus Einträge veröffentlicht.`

Spielregeln checkbox label: the word **Spielregeln** is a link to `{base}de/rechtliches/#spielregeln`. Surrounding text exactly:

`Ich stimme den Spielregeln zu.`

Honeypot: existing `meldung-hp` / `firma` pattern (`aria-hidden`, `tabindex="-1"`, `autocomplete="off"`). Unique input ids on this page (prefix `org-`).

Submit button: `Absenden`.

### 7.3 Result pages

Do not fork `/de/meldung/danke/` or `/de/meldung/fehler/`. Existing danke copy already covers “we review; we may follow up if you gave an email.”

### 7.4 Rechtliches — Spielregeln

On `/de/rechtliches/`, after the existing licence / Open Data paragraphs, add `<section id="spielregeln">` with `<h2>Spielregeln</h2>` and these paragraphs, exactly:

`Chreis+ sammelt öffentlich zugängliche Angaben zu Treffpunkten, Aktivitäten und Ressourcen und veröffentlicht sie als Verzeichnis.`

`Wer eine Organisation einträgt, erklärt, für sie sprechen zu dürfen, und stimmt zu, dass Chreis+ die angegebene Website abruft und abgeleitete Einträge öffentlich zeigt.`

`Veröffentlichte Daten stehen unter CC BY-SA 4.0. Details: Open Data. Ursprungstexte und Bilder der Quelle sind davon nicht automatisch erfasst.`

`Anfragen werden geprüft. Eine Aufnahme ist nicht garantiert.`

`Kontaktangaben dienen nur dieser Anfrage und werden nach Abschluss oder Ablehnung gelöscht.`

`Kein Konto, kein Login.`

“Open Data” in the third paragraph is a link to `{base}de/open-data/`.

Closing line, a link: `Organisation eintragen` → `{base}de/quellen/#organisation-eintragen`.

Do not add a footer item. Meta description of Rechtliches may stay as today; the new section is indexable with the page.

## 8. Mail

Reuse `moderationMailBody`. For `typ === "organisation"`:

- Subject: `Neue Meldung: organisation` (same `Neue Meldung: ${typ}` pattern)
- Text lines: Typ, Organisationsname, Website (`quelle_url`), Kontaktperson (`kontakt_name`), Ergänzung (`freitext` or `—`), `Einwilligung Erfassung: true`, `Einwilligung Spielregeln: true`, `Kontakt: vorhanden`, blank line, `Admin: {adminUrl}`
- Do **not** put `kontakt` (email) in the mail. Moderators read it in PocketBase, where deletion on `erledigt`/`abgelehnt` applies.

## 9. Operator workflow

1. Mail arrives at `MODERATION_EMAIL`.
2. Open the Meldung in PocketBase Admin; open the website; confirm both consent flags are true.
3. Set `bestaetigt` or `abgelehnt`.
4. If confirmed: add a Quellregister file via the existing Block 1 flow (and any organisation metadata that flow already requires). Rebuild/publish as usual. The next Quellenverzeichnis build shows the card.
5. Set `erledigt` (or leave `abgelehnt`). `kontakt` is cleared automatically.

No Meldung content is rendered into public templates from PocketBase.

## 10. Testing & acceptance

Run offline in CI. No Infomaniak credentials. Proof instance remains `core/beispiel-stadt` / mini-instance.

1. `validateMeldungForm` accepts a minimal organisation payload (name, `https` website, contact name, email, both consents `true`) and stores trimmed values; `freitext` null when omitted.
2. Rejects missing/blank `organisation_name`, `kontakt_name`, `kontakt`, `quelle_url`; non-http(s) website; invalid email; either consent missing or not `true`; `freitext` over 2000; `typ: einzelerfassung`.
3. Existing korrektur/quelle cases still pass; quelle/korrektur still allow omitted `kontakt`.
4. `handleMeldungSubmit` for organisation creates a record with `status: eingereicht`, `priorisiert: false`, both consents true, and does not call `setPriorisiert`.
5. Honeypot still redirects to danke without create; rate-limit still fehler.
6. `moderationMailBody` for organisation includes name, website, contact person name, and both consent lines; body does not contain the email address.
7. Built `/de/quellen/` contains `<details id="organisation-eintragen">` without `open`, summary `Organisation eintragen?`, `name="typ" value="organisation"`, both checkbox names with `value="true"` and `required`, Spielregeln `href` ending in `de/rechtliches/#spielregeln`, honeypot `firma`, POST to `/de/meldung/senden/`. Form sits after the intro and before the card list or empty sentence.
8. Built `/de/rechtliches/` contains `id="spielregeln"`, heading `Spielregeln`, the six paragraphs in §7.4, Open Data link, and link to `de/quellen/#organisation-eintragen`.
9. `/de/quelle-melden/` and detail-page Korrektur forms are unchanged in placement and `typ`.
10. `core/web` tests, typecheck, and `astro build` against `core/beispiel-stadt` stay green. `core/web` and `core/src/chreisplus` still do not mention `instance-zuerich`.

## 11. Explicit later to-dos

1. Auto-open `<details>` from `#organisation-eintragen` if operators want a guaranteed expanded state.
2. Duplicate detection against already listed organisation names or websites.
3. Apply script from a confirmed organisation Meldung → Quellregister YAML.
4. Automated submitter ack/outcome mail.
5. Opt-out / Abmeldung from the directory (still a non-goal of the Quellenverzeichnis spec).
6. Public Einzelerfassung.
