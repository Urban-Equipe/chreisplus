# wiederholung ↔ ICS contract Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make GZ `wiederholung` display text safe for the public ICS feed, write one-off `start`/`ende` with Europe/Zurich offsets, then set the GZ sources `aktiv: true` and run a supervised live crawl.

**Architecture:** Keep one dual-use `wiederholung` string. `termine.py` attaches `ZoneInfo("Europe/Zurich")` on one-off datetimes and still omits `start` for series. `ics.ts` copies `RRULE` only when the trimmed value starts with `FREQ=` or `RRULE:` (case-sensitive). No schema split, no Astro UI changes, no RRULE generator.

**Tech Stack:** Python 3.12 (`zoneinfo`), pytest via `uv --project core`, TypeScript ICS exporter, Vitest in `core/web`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-31-wiederholung-ics-vertrag-design.md`
- Vocabulary: **Aktivität** / **Treffpunkt** only
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`
- Do not change list/detail Astro; only `core/web/src/lib/export/ics.ts` and its tests
- Do not derive RRULE from GZ tables (Block 2.7)
- Do not add a second schema field for display vs RRULE
- Do not teach ICS to accept naive ISO as Zurich wall time
- `core/src/chreisplus/` must never import `instance-zuerich/`
- No network in CI / in Tasks 1–3; Task 4 live run is operator-only against `https://gz-zh.ch/`
- `instance-zuerich/data/**/*.json` and `state/run-report.json` are gitignored — do not force-add them
- zsh: do not paste `# comments` on the same line as a command
- Pytest from repo root: `uv run --project core pytest …`
- Vitest: `cd core/web && npx vitest run …`
- Work on branch `feat/gz-zh-quelle` in `/Users/lars/Sites/chreisplus-gz-zh`

## File map

| Path | Responsibility |
|------|----------------|
| `core/src/chreisplus/transform/termine.py` | Zurich offset on one-off `start`/`ende`; series unchanged |
| `core/tests/transform/test_termine.py` | Offset, winter, fallback conversion, series still no `start` |
| `core/tests/transform/test_pipeline.py` | One-off path keeps offset through `transform_record` |
| `core/web/src/lib/export/ics.ts` | Prefix guard: `FREQ=` / `RRULE:` only |
| `core/web/test/export.test.ts` | German display text must not become `RRULE` |
| `instance-zuerich/quellen/gz-zh.yml` | `aktiv: true` |
| `instance-zuerich/quellen/gz-zh-standorte.yml` | `aktiv: true` |

---

### Task 1: Zurich offset on GZ one-off `start`/`ende`

**Files:**
- Modify: `core/tests/transform/test_termine.py`
- Modify: `core/src/chreisplus/transform/termine.py`
- Modify: `core/tests/transform/test_pipeline.py` (append one test)

**Interfaces:**
- Consumes: existing `apply_termine(*, termine_html, nextdate2=None, nextdate=None) -> TerminResult`
- Produces: `TerminResult.start` / `.ende` as ISO-8601 with `Europe/Zurich` offset for one-offs; series still `start=None`, `ende=None`, German `wiederholung`

- [ ] **Step 1: Write the failing termin tests**

Replace `core/tests/transform/test_termine.py` with:

```python
from chreisplus.transform.termine import TerminError, apply_termine
import pytest

TABLE_ONE = (
    "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
)
TABLE_WINTER = (
    "<table><tr><td>Mo.</td><td>12.01.2026</td><td>10:15–11:15 Uhr</td></tr></table>"
)
TABLE_RHYTHM = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>07.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mo.</td><td>14.09.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "</table>"
)
TABLE_MIXED = (
    "<table>"
    "<tr><td>Mo.</td><td>31.08.2026</td><td>10:15–11:15 Uhr</td></tr>"
    "<tr><td>Mi.</td><td>02.09.2026</td><td>18:00–19:00 Uhr</td></tr>"
    "</table>"
)


def test_single_termin_sets_start_ende():
    r = apply_termine(termine_html=TABLE_ONE)
    assert r.wiederholung is None
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende == "2026-08-31T11:15:00+02:00"


def test_winter_one_off_uses_plus_one():
    r = apply_termine(termine_html=TABLE_WINTER)
    assert r.wiederholung is None
    assert r.start == "2026-01-12T10:15:00+01:00"
    assert r.ende == "2026-01-12T11:15:00+01:00"


def test_same_weekday_time_compact_wiederholung():
    r = apply_termine(termine_html=TABLE_RHYTHM)
    assert r.start is None
    assert r.ende is None
    assert r.wiederholung == "montags 10:15–11:15 · 3 Termine"


def test_mixed_termine_summary():
    r = apply_termine(termine_html=TABLE_MIXED)
    assert r.wiederholung is not None
    assert "2" in r.wiederholung
    assert r.start is None


def test_nextdate2_naive_gets_zurich_offset():
    r = apply_termine(termine_html=None, nextdate2="2026-08-31T10:15:00")
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende is None
    assert r.wiederholung is None


def test_nextdate2_utc_converts_to_zurich():
    r = apply_termine(termine_html=None, nextdate2="2026-08-31T08:15:00Z")
    assert r.start == "2026-08-31T10:15:00+02:00"


def test_empty_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, nextdate2=None)
```

Append to `core/tests/transform/test_pipeline.py` (keep existing tests; add this function after `test_pipeline_applies_termine_and_treffpunkt_and_kategorien`):

```python
def test_pipeline_one_off_start_has_zurich_offset():
    source = Source(
        id="gz",
        name="GZ Test",
        organisation={"name": "GZ"},
        adapter="crawl",
        url="file:listing.json",
        frequenz="woechentlich",
        entitaet="aktivitaet",
        external_id_path="url",
        mapping={
            "titel": "title",
            "weblokalisierung": "url",
            "kategorien": "sparten",
        },
        kategorien_mapping={"Bewegung/Tanz": ["meet"]},
        defaults={"kategorien": ["meet"]},
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )
    raw = {
        "url": "https://example.org/gz-oerlikon/angebote/yoga/",
        "title": "Yoga, GZ Oerlikon",
        "sparten": "Bewegung/Tanz",
        "termine_html": (
            "<table><tr><td>Mo.</td><td>31.08.2026</td><td>10:00–11:00 Uhr</td></tr></table>"
        ),
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["start"] == "2026-08-31T10:00:00+02:00"
    assert result["ende"] == "2026-08-31T11:00:00+02:00"
    assert result["wiederholung"] is None
```

`Source`, `INSTANCE`, `transform_record`, and `TransformError` are already imported in that file.

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
uv run --project core pytest -q core/tests/transform/test_termine.py core/tests/transform/test_pipeline.py::test_pipeline_one_off_start_has_zurich_offset
```

Expected: FAIL. `test_single_termin_sets_start_ende` actual `start` is `2026-08-31T10:15:00` (no offset). Do not implement until this fail is visible.

- [ ] **Step 3: Write minimal implementation**

In `core/src/chreisplus/transform/termine.py`:

1. Add `from zoneinfo import ZoneInfo`.
2. Add `_ZURICH = ZoneInfo("Europe/Zurich")` next to `_WEEKDAYS`.
3. Replace `_parse_fallback` and `_combine` with:

```python
def _as_zurich(parsed: datetime) -> datetime:
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=_ZURICH)
    return parsed.astimezone(_ZURICH)


def _parse_fallback(value: str | None) -> datetime | None:
    if not value or not value.strip():
        return None
    candidate = value.strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(candidate)
    except ValueError:
        for format_ in ("%d.%m.%Y %H:%M", "%d.%m.%Y, %H:%M"):
            try:
                return _as_zurich(datetime.strptime(candidate, format_))
            except ValueError:
                continue
        return None
    return _as_zurich(parsed)


def _combine(date: datetime, clock: str) -> str:
    time = datetime.strptime(clock, "%H:%M").time()
    naive = datetime.combine(date.date(), time)
    return _as_zurich(naive).isoformat(timespec="seconds")
```

Leave `apply_termine` control flow unchanged: series still return `start=None`, `ende=None`, German `wiederholung`. Do not attach the next occurrence as `start`.

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
uv run --project core pytest -q core/tests/transform/test_termine.py core/tests/transform/test_pipeline.py
```

Expected: PASS (all tests in those two files).

- [ ] **Step 5: Commit**

```bash
git add core/tests/transform/test_termine.py core/src/chreisplus/transform/termine.py core/tests/transform/test_pipeline.py
git commit -m "$(cat <<'EOF'
feat: write GZ one-off start/ende with Europe/Zurich offset

EOF
)"
```

---

### Task 2: ICS copies RRULE only for `FREQ=` / `RRULE:` prefixes

**Files:**
- Modify: `core/web/test/export.test.ts` (`describe("buildCalendarIcs")`)
- Modify: `core/web/src/lib/export/ics.ts`

**Interfaces:**
- Consumes: existing `buildCalendarIcs(events: JoinedEntity[], calName: string): string` and `vevent`
- Produces: `icsRruleValue(wiederholung: string): string | null` used by `vevent`; `RRULE` line only when the trimmed string starts with `FREQ=` or `RRULE:`

- [ ] **Step 1: Write the failing ICS tests**

Inside `describe("buildCalendarIcs")` in `core/web/test/export.test.ts`, after the existing `"skips naive and date-only starts; keeps offset/Z DTSTART"` test, add:

```typescript
  it("does not copy German wiederholung as RRULE", () => {
    const display: JoinedEntity = {
      ...oneOff,
      id: "ak_gz",
      wiederholung: "montags 10:15–11:15 · 3 Termine",
    };
    const seriesNoStart: JoinedEntity = {
      ...rruleOnly,
      id: "ak_gz_serie",
      wiederholung: "montags 10:15–11:15 · 3 Termine",
    };
    const padded: JoinedEntity = {
      ...weekly,
      id: "ak_pad",
      wiederholung: "  FREQ=WEEKLY;BYDAY=FR",
    };

    const withDisplay = buildCalendarIcs([display], "Aktivitäten");
    const displayEvent = withDisplay.split("BEGIN:VEVENT").find((block) =>
      block.includes("UID:ak_gz@chreisplus"),
    );
    expect(displayEvent).toBeDefined();
    expect(displayEvent).not.toContain("RRULE:");
    expect(withDisplay).not.toContain("RRULE:montags");

    const noStart = buildCalendarIcs([seriesNoStart], "Aktivitäten");
    expect(noStart).not.toContain("ak_gz_serie@chreisplus");

    const withPad = buildCalendarIcs([padded], "Aktivitäten");
    expect(withPad).toContain("UID:ak_pad@chreisplus");
    expect(withPad).toContain("RRULE:FREQ=WEEKLY;BYDAY=FR");
  });
```

Do not use `expect(ics).not.toContain("RRULE:")` on a full calendar: `VTIMEZONE` already contains yearly `RRULE` lines.

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
cd core/web && npx vitest run test/export.test.ts
```

Expected: FAIL. `displayEvent` contains `RRULE:montags 10:15–11:15 · 3 Termine` because `vevent` copies any non-empty `wiederholung`.

- [ ] **Step 3: Write minimal implementation**

In `core/web/src/lib/export/ics.ts`, add this helper above `vevent`:

```typescript
function icsRruleValue(wiederholung: string): string | null {
  const value = wiederholung.trim();
  if (value.startsWith("RRULE:")) {
    return value.slice("RRULE:".length);
  }
  if (value.startsWith("FREQ=")) {
    return value;
  }
  return null;
}
```

Replace the `wiederholung` block inside `vevent` with:

```typescript
  if (typeof entity.wiederholung === "string") {
    const rule = icsRruleValue(entity.wiederholung);
    if (rule) {
      lines.push(`RRULE:${rule}`);
    }
  }
```

Keep the existing `start` / `zurichWall` gate. Do not emit a `VEVENT` for German `wiederholung` without offset `start`. Prefix check is case-sensitive; `freq=` stays display text.

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
cd core/web && npx vitest run test/export.test.ts
```

Expected: PASS. Existing `FREQ=WEEKLY;BYDAY=WE` test still copies `RRULE`. Naive `start` still omitted.

- [ ] **Step 5: Commit**

```bash
git add core/web/test/export.test.ts core/web/src/lib/export/ics.ts
git commit -m "$(cat <<'EOF'
fix: copy ICS RRULE only for FREQ= and RRULE: prefixes

EOF
)"
```

---

### Task 3: Activate GZ sources

**Files:**
- Modify: `instance-zuerich/quellen/gz-zh.yml` (last line `aktiv: false` → `aktiv: true`)
- Modify: `instance-zuerich/quellen/gz-zh-standorte.yml` (last line `aktiv: false` → `aktiv: true`)

**Interfaces:**
- Consumes: Tasks 1–2 (ICS is safe; one-offs have offsets)
- Produces: both GZ YAMLs with `aktiv: true` so `runner._run_source` no longer returns `skip_reason: inactive`

- [ ] **Step 1: Flip `aktiv` on both YAML files**

In `instance-zuerich/quellen/gz-zh.yml` change the last line from `aktiv: false` to `aktiv: true`.

In `instance-zuerich/quellen/gz-zh-standorte.yml` change the last line from `aktiv: false` to `aktiv: true`.

Do not change URLs, selectors, or `kategorien_mapping`.

- [ ] **Step 2: Confirm the files parse as aktiv**

Run:

```bash
uv run --project core python -c "from pathlib import Path; from chreisplus.register.loader import load_quelle_file; a=load_quelle_file(Path('instance-zuerich/quellen/gz-zh.yml')); b=load_quelle_file(Path('instance-zuerich/quellen/gz-zh-standorte.yml')); assert a.aktiv and b.aktiv, (a.aktiv, b.aktiv); print(a.id, a.aktiv, b.id, b.aktiv)"
```

Expected stdout: `gz-zh True gz-zh-standorte True`

- [ ] **Step 3: Commit**

```bash
git add instance-zuerich/quellen/gz-zh.yml instance-zuerich/quellen/gz-zh-standorte.yml
git commit -m "$(cat <<'EOF'
feat: activate GZ Zürich Aktivität and Treffpunkt sources

EOF
)"
```

---

### Task 4: Regression suite and supervised live run

**Files:**
- None in git (live output is gitignored)
- Read: `instance-zuerich/state/run-report.json` after the run

**Interfaces:**
- Consumes: Tasks 1–3
- Produces: operator confirmation that pytest + vitest are green and the live GZ sources wrote on the order of ~1084 Aktivitäten and 17 Treffpunkte

- [ ] **Step 1: Run the offline regression suite**

From repo root:

```bash
uv run --project core pytest -q
```

Expected: all passed (count may be 135+; zero failures).

Then:

```bash
cd core/web && npx vitest run test/export.test.ts
```

Expected: PASS.

- [ ] **Step 2: Supervised live run (network)**

This step hits `https://gz-zh.ch/`. Do not run it in CI. Do not commit `instance-zuerich/data/` or `state/`.

From repo root, with network enabled:

```bash
uv run --project core chreisplus run --instance instance-zuerich --force
```

Expected: process exit code 0.

- [ ] **Step 3: Inspect `run-report.json` and Bestand counts**

Run:

```bash
uv run --project core python -c "
import json
from pathlib import Path
report = json.loads(Path('instance-zuerich/state/run-report.json').read_text())
by_id = {s['id']: s for s in report['sources']}
gz = by_id['gz-zh']
st = by_id['gz-zh-standorte']
ak = list(Path('instance-zuerich/data/aktivitaeten/gz-zh').glob('*.json'))
tp = list(Path('instance-zuerich/data/treffpunkte/gz-zh-standorte').glob('*.json'))
print('gz-zh', gz['status'], 'new', gz['new'], 'errors', len(gz['errors']))
print('gz-zh-standorte', st['status'], 'new', st['new'], 'errors', len(st['errors']))
print('aktivitaeten files', len(ak))
print('treffpunkte files', len(tp))
assert gz['status'] != 'failed', gz
assert st['status'] != 'failed', st
assert len(ak) > 0, 'zero Aktivitäten'
assert len(tp) == 17, len(tp)
"
```

Expected:

- `gz-zh` status not `failed`, `errors` empty or only per-record skips (not a source failure)
- `aktivitaeten files` on the order of ~1084 (live listing moves; **zero is a fail**)
- `treffpunkte files` exactly **17**
- Do not fail solely because `new` is 0 on a second `--force` (unchanged upserts)

If `gz-zh` status is `failed` or Aktivität count is 0: stop, do not treat the slice as done, report the `errors` list.

- [ ] **Step 4: No commit of generated data**

Confirm `git status` does not stage `instance-zuerich/data/` or `state/`. If the live run is the first activation, there is nothing further to commit unless you added notes (do not add notes unless asked).
