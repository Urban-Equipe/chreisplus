# chreisplus — `wiederholung` ↔ ICS contract (GZ live-gate)

Date: 2026-08-31  
Status: draft for review  
Depends on: `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md`, `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md`  
Amends: GZ Quellen §5.2 (timezone) and non-goal “do not touch `core/web/`”; Block 2.2 §3.5 / ICS `RRULE` copy rule.

This slice unblocks `aktiv: true` for the shared GZ Zürich sources. It does **not** generate RRULE from GZ date tables (that is Block 2.7).

---

## 0. Why this is built

GZ Phase 1 writes German display text into `wiederholung` (`montags 10:15–11:15 · 3 Termine`). Blocks 2.2–2.4 treat the same field as an iCalendar `RRULE` (`FREQ=WEEKLY;BYDAY=WE`). The ICS exporter copies any non-empty string as `RRULE:`. GZ one-off `start` values are naive local datetimes; the exporter requires an explicit offset and drops naive events.

With `aktiv: true` today, the public feed would either omit almost all GZ Aktivitäten or, if a later change adds `start` next to German text, emit invalid `RRULE` lines.

Product decisions for this slice:

1. Recurring GZ programme items stay **out of ICS** until Block 2.7. The website keeps showing the German rhythm.
2. `wiederholung` stays **one dual-use string** (no schema split).
3. GZ one-offs write **Europe/Zurich offsets** so they appear in ICS.

---

## 1. Goal

After this slice:

1. `wiederholung` that starts with `FREQ=` or `RRULE:` is copied into ICS as `RRULE` (existing ICS-source behaviour).
2. Any other `wiederholung` string is display text. ICS does not emit a `RRULE` line for it.
3. GZ one-off `start`/`ende` are ISO-8601 with `Europe/Zurich` offset (`+01:00` or `+02:00` per that instant).
4. GZ series (≥2 parseable rows) still have German `wiederholung` and **no** `start`/`ende`, so they produce no `VEVENT`.
5. `gz-zh.yml` and `gz-zh-standorte.yml` are `aktiv: true`.
6. A supervised live run of `instance-zuerich` is an operator step after the tests are green, not a CI gate.

Success = acceptance tests in §8.

## 2. Non-goals

- Deriving RRULE / `RDATE` / `UNTIL` from GZ popover tables (Block 2.7)
- Splitting `wiederholung` into two schema fields
- Changing list/detail UI (it already prints the stored string)
- Detail-page `beschreibung`, Sparten remapping, Treffpunkt geo
- Exploding one Aktivität into N `VEVENT`s
- Teaching the ICS exporter to treat naive ISO as Zurich wall time

---

## 3. Field contract

`wiederholung` remains `string | null` on `aktivitaet.json`. No new property.

| Stored value | Website | ICS `RRULE` |
|--------------|---------|-------------|
| `null` / empty | omit | omit |
| trimmed value starts with `FREQ=` | print as stored | copy as `RRULE:{value}` |
| trimmed value starts with `RRULE:` | print as stored | copy the suffix after `RRULE:` (same as today) |
| anything else (GZ German summaries) | print as stored | omit `RRULE` |

Detection is a case-sensitive prefix check on the trimmed string. Do not parse or validate RRULE. `freq=` (lowercase) is display text. A string that starts with `FREQ=` but would be rejected by a calendar app is still copied (unchanged from 2.2).

`start` / `ende` remain the only way onto the ICS feed. The 2.2 rule stands: no parseable `start` with offset → no `VEVENT`. Display-only `wiederholung` does not by itself include or exclude an event; GZ series stay out because they have no `start`.

---

## 4. GZ termin heuristic (amendment)

Keep the Phase 1 rhythm rules:

1. 0 parseable rows and no usable `nextdate2`/`nextdate` → try `karte_datum` as one-off (Zurich offset); if that fails → `TerminError` (record skip). See `docs/superpowers/specs/2026-08-31-gz-karte-datum-fallback-design.md`.
2. Exactly 1 row → `start` and `ende` (if end clock present); `wiederholung` = null.
3. ≥ 2 rows → German `wiederholung`; `start` and `ende` stay **null** (do not set the next occurrence). Compact form when weekday and clock times match: `montags 10:15–11:15 · N Termine`. Otherwise: `mehrere Termine (N) · DD.MM.YYYY–DD.MM.YYYY`.

Timezone (replaces “naive wall time is acceptable”):

- Combine date + clock in `Europe/Zurich` via `zoneinfo.ZoneInfo`.
- Serialise with offset (`isoformat`). Example: 31 Aug 2026 10:15 → `2026-08-31T10:15:00+02:00`; a January one-off → `+01:00`.
- Naive `nextdate`/`nextdate2` fallbacks get the same Zurich zone. If the fallback already has an offset, convert to Zurich and serialise with that offset. Strip `Z`/UTC by converting, not by dropping `tzinfo`.

Do not invent dates. Do not attach `start` to series so they cannot leak into ICS as one-offs.

---

## 5. ICS exporter

In `core/web/src/lib/export/ics.ts`, `vevent`:

1. Unchanged: require `start` matching the existing offset/Z regex; else return null.
2. Change: emit `RRULE` only when `wiederholung` is a non-empty string **and** the trimmed value starts with `FREQ=` or `RRULE:` (case-sensitive).
3. Unchanged: `RRULE:` prefix is stripped before the `RRULE:` line so the value is not doubled.

Website list/detail keep printing `wiederholung` as stored. No Astro changes.

---

## 6. Activation and live run

After §8 tests pass:

1. Set `aktiv: true` on `instance-zuerich/quellen/gz-zh.yml` and `gz-zh-standorte.yml`.
2. Supervised operator run: `chreisplus run --instance instance-zuerich --force`.
3. Inspect `run-report.json`: expect on the order of ~1084 Aktivitäten and 17 Treffpunkte (counts may move with the live listing). Fail the run if the Aktivität source errors or returns zero records.

Do not add a CI job that hits `https://gz-zh.ch/`.

---

## 7. Error handling

| Condition | Behaviour |
|-----------|-----------|
| GZ series (German `wiederholung`, no `start`) | Valid Bestand; omitted from ICS |
| GZ one-off with Zurich offset | `VEVENT` without `RRULE` |
| `wiederholung` display text **and** a valid `start` | `VEVENT` without `RRULE` (not expected from GZ Phase 1; guard exists so this cannot poison the feed) |
| Naive `start` | omitted from ICS (existing) |
| DST boundary | `ZoneInfo` decides `+01:00` vs `+02:00` |
| String starting `FREQ=` but invalid for calendar apps | still copied (no new parser) |

---

## 8. Acceptance tests

No network.

**Termin unit** (`core/tests/transform/test_termine.py`):

- 31.08.2026 10:15–11:15 → `start` `2026-08-31T10:15:00+02:00`, `ende` `…+02:00`, `wiederholung` null.
- A January 2026 one-off → `+01:00`.
- Three identical Monday slots → `wiederholung` `montags 10:15–11:15 · 3 Termine`, `start`/`ende` null.
- Mixed weekday/time → non-compact summary containing the count, `start` null.
- Empty → `TerminError`.

**ICS unit** (`core/web/test/export.test.ts`):

- Existing `FREQ=WEEKLY;BYDAY=WE` still appears as `RRULE:FREQ=WEEKLY;BYDAY=WE`.
- Entity with valid offset `start` and `wiederholung` `montags 10:15–11:15 · 3 Termine` appears as a `VEVENT` and must **not** contain `RRULE:montags` or any `RRULE:` line.
- Entity with German `wiederholung` and no `start` is omitted.
- Naive `start` still omitted.

**Regression:** `uv run --project core pytest -q` and the existing web ICS tests stay green.

## 9. Files

| Path | Change |
|------|--------|
| `core/src/chreisplus/transform/termine.py` | Zurich offset on one-off `start`/`ende` |
| `core/tests/transform/test_termine.py` | Offset + winter case |
| `core/tests/transform/test_pipeline.py` | Expect offset if the fixture path asserts `start` |
| `core/web/src/lib/export/ics.ts` | Prefix guard for `RRULE` |
| `core/web/test/export.test.ts` | Display-text `wiederholung` must not become `RRULE` |
| `instance-zuerich/quellen/gz-zh.yml` | `aktiv: true` |
| `instance-zuerich/quellen/gz-zh-standorte.yml` | `aktiv: true` |
| `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md` | §5.2 timezone; allow ICS exporter touch |
| `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md` | `RRULE` copy rule |

---

## 10. Follow-ups (named, not this slice)

1. Block 2.7: RRULE (or equivalent) from GZ tables; then series can enter ICS.
2. Optional later split: display field vs `rrule` if dual-use becomes painful.
3. GZ detail pages / `beschreibung`.
