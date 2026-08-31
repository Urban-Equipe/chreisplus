# chreisplus — GZ `.filter-date` / `karte_datum` fallback

Date: 2026-08-31  
Status: draft for review  
Depends on: `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md`, `docs/superpowers/specs/2026-08-31-wiederholung-ics-vertrag-design.md`  
Amends: GZ Quellen §5.1–5.2 (selectors + termin heuristic); `wiederholung` ↔ ICS Vertrag §4 (fallback chain).

After the live GZ crawl, ~246 Aktivitäten were skipped with `no usable dates`. Those cards have no `a[data-content]` popover and no `data-nextdate` / `data-nextdate2`, but every one exposes a concrete next occurrence in `.filter-date` (e.g. `Mi. 2.09.2026 15:00 –18:00 Uhr`).

---

## 0. Why this is built

The Phase-1 termin helper only reads the multi-date popover table and the optional `nextdate*` attributes. GZ’s AJAX listing omits the popover whenever the card does **not** show “+ weitere Daten”. Those cards still render a single next date/time in `.filter-date`. Skipping them drops one-offs (Feste, Flohmärkte, Einzelworkshops, …) that already have a wall-clock occurrence on the listing.

Product decisions for this slice:

1. Cards with only `.filter-date` become **one-offs** with Zurich-offset `start`/`ende` (same as a 1-row popover) so they appear in ICS.
2. Popover rows and `nextdate*` stay higher priority; `karte_datum` is last resort only.
3. The CSS selector stays in YAML; Core only parses a generic free-text card date string.

---

## 1. Goal

After this slice:

1. `gz-zh.yml` extracts raw `karte_datum` from `.filter-date`.
2. `apply_termine` accepts optional `karte_datum` and uses it only when there are **0 parseable popover rows** and **no usable `nextdate2`/`nextdate`**.
3. A successful `karte_datum` parse yields `start` (and `ende` if an end clock is present), Zurich offset, `wiederholung = null`.
4. Unparseable `karte_datum` with no other date source still raises `TerminError("no usable dates")` — do not invent dates.
5. Existing series / one-off / `nextdate` behaviour is unchanged when higher-priority sources succeed.

Success = acceptance tests in §7.

## 2. Non-goals

- Deriving RRULE / series rhythm from card text (Block 2.7)
- Fetching detail pages for dates
- Special handling for `ausgebucht` (still import if dates parse)
- Hardcoding `.filter-date` inside Core
- Changing ICS exporter or list/detail UI
- Guaranteeing live skip count is exactly 0 (operator check only)

---

## 3. YAML / raw field

In `instance-zuerich/quellen/gz-zh.yml` selectors:

| Raw key | Selector |
|---------|----------|
| `karte_datum` | `.filter-date` (element text) |

Existing keys `termine_html`, `nextdate2`, `nextdate` unchanged.

`karte_datum` is not mapped into a canonical dotted path; the termin helper consumes it like `termine_html`.

---

## 4. Termin heuristic (amendment)

Replace the “0 rows → nextdate or error” rule with:

1. Parse popover rows from `termine_html` as today.
2. If ≥1 parseable row → existing one-off / series rules (ignore `karte_datum`).
3. If 0 parseable rows → try `nextdate2`, then `nextdate` (ISO or `DD.MM.YYYY HH:MM`, Zurich) as today.
4. If still no start → try `karte_datum` (see §5). On success: one-off `start`/`ende`, `wiederholung = null`.
5. Else → `TerminError("no usable dates")`.

Do not attach `karte_datum` as `start` when a multi-row popover already produced `wiederholung`. Do not invent dates.

Timezone for `karte_datum` matches the one-off path: combine date + clock in `Europe/Zurich`, serialise with offset.

---

## 5. `karte_datum` parse

Input: free text from the listing card (may include newlines, `Uhr`, optional “+ weitere Daten” noise).

Required:

- Date `D.M.YYYY` or `DD.MM.YYYY`
- Start clock `HH:MM` (24h)

Optional:

- Weekday token `Mo`…`So` with optional `.` (ignored for the ISO fields; not validated against the calendar date)
- End clock after `–` or `-` as `HH:MM`
- Trailing `Uhr`

On success:

- `start` = Zurich ISO with offset from date + start clock
- `ende` = Zurich ISO from date + end clock if present, else `null`
- `wiederholung` = `null`

On failure (missing date or start, or no match): treat as no usable `karte_datum` and fall through to `TerminError` if no higher source applied.

Whitespace and the “weitere Daten” phrase must not block a match when date + start are present. Prefer the first date/time range in the string.

---

## 6. Pipeline wiring

`transform/pipeline.py`:

- Treat `karte_datum` like the other termin keys when deciding whether to call `apply_termine` (any of `termine_html`, `nextdate2`, `nextdate`, `karte_datum` present in raw).
- Pass `karte_datum=raw.get("karte_datum")` into `apply_termine`.

No crawl-adapter changes beyond the new YAML selector.

---

## 7. Acceptance tests

1. **Unit — summer one-off:** only `karte_datum="Mo. 31.08.2026 18:00 –19:00 Uhr"` → `start`/`ende` with `+02:00`, `wiederholung=null`.
2. **Unit — winter:** January date → `+01:00`.
3. **Unit — no end:** date + start only → `ende=null`.
4. **Unit — noise:** text includes `+ weitere Daten` but no popover → still one-off from first date/time.
5. **Unit — priority popover:** 1-row or ≥2-row `termine_html` plus `karte_datum` → popover wins (one-off or series as today).
6. **Unit — priority nextdate:** empty popover, usable `nextdate2`, plus `karte_datum` → `nextdate2` wins.
7. **Unit — error:** unparseable `karte_datum` and no other source → `TerminError`.
8. **Wiring / fixture:** article without `data-content`, with `.filter-date` text → written Aktivität with Zurich `start` (no network).

Live `chreisplus run --force` on `instance-zuerich` is an operator step: expect `no usable dates` skips near zero; leftover skips only for empty/broken card text.

---

## 8. Files expected to change

| Path | Change |
|------|--------|
| `core/src/chreisplus/transform/termine.py` | `karte_datum` arg + last-resort parser |
| `core/src/chreisplus/transform/pipeline.py` | Pass-through + trigger key |
| `core/tests/transform/test_termine.py` | Cases in §7 |
| `core/tests/transform/test_pipeline.py` (and/or crawl fixture test) | Wiring / fixture case |
| `instance-zuerich/quellen/gz-zh.yml` | `karte_datum: .filter-date` |
| This design + parent specs §5.1/§5.2 / Vertrag §4 | Documented amendments |

No `core/web/` changes.

---

## 9. Follow-ups (not this slice)

1. Alert when a source’s error ratio is high (already noted earlier).
2. Block 2.7 RRULE from popover tables for true series.
3. Optional: validate weekday token against the parsed date (warn-only).
