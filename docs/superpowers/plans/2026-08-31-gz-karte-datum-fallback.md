# GZ `karte_datum` fallback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recover GZ listing cards that lack the multi-date popover by parsing `.filter-date` text (`karte_datum`) as a last-resort one-off with Zurich `start`/`ende`.

**Architecture:** YAML selector extracts card text; `apply_termine(..., karte_datum=)` parses it only after empty popover rows and failed `nextdate*` fallbacks. Same one-off Zurich path as a 1-row table.

**Tech Stack:** Python 3.12 (`zoneinfo`, `re`), pytest via `uv --project core`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-31-gz-karte-datum-fallback-design.md`
- Vocabulary: **Aktivität** / **Treffpunkt** only
- Do not hardcode `.filter-date` in Core
- Do not derive RRULE from card text
- Do not invent dates when parse fails
- Popover rows and `nextdate*` stay higher priority than `karte_datum`
- No `core/web/` changes
- No network in CI / Tasks 1–2; live run is optional operator step
- `core/src/chreisplus/` must never import `instance-zuerich/`
- Pytest from repo root: `uv run --project core pytest …`
- Work on branch `feat/gz-zh-quelle` in `/Users/lars/Sites/chreisplus`

## File map

| Path | Responsibility |
|------|----------------|
| `core/src/chreisplus/transform/termine.py` | `karte_datum` arg + last-resort text parser |
| `core/tests/transform/test_termine.py` | Spec §7 unit cases |
| `core/src/chreisplus/transform/pipeline.py` | Pass `karte_datum`; include in trigger keys |
| `core/tests/transform/test_pipeline.py` | Wiring: raw `karte_datum` only → Zurich one-off |
| `instance-zuerich/quellen/gz-zh.yml` | `karte_datum: .filter-date` |

---

### Task 1: `apply_termine` last-resort `karte_datum` parser

**Files:**
- Modify: `core/tests/transform/test_termine.py`
- Modify: `core/src/chreisplus/transform/termine.py`

**Interfaces:**
- Consumes: existing `apply_termine(*, termine_html, nextdate2=None, nextdate=None) -> TerminResult`
- Produces: `apply_termine(*, termine_html, nextdate2=None, nextdate=None, karte_datum=None) -> TerminResult`; on last-resort success, one-off Zurich `start`/`ende`

- [ ] **Step 1: Write the failing termin tests**

Append to `core/tests/transform/test_termine.py`:

```python
def test_karte_datum_summer_one_off():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 31.08.2026 18:00 –19:00 Uhr",
    )
    assert r.wiederholung is None
    assert r.start == "2026-08-31T18:00:00+02:00"
    assert r.ende == "2026-08-31T19:00:00+02:00"


def test_karte_datum_winter_offset():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 12.01.2026 10:15–11:15 Uhr",
    )
    assert r.start == "2026-01-12T10:15:00+01:00"
    assert r.ende == "2026-01-12T11:15:00+01:00"


def test_karte_datum_without_end():
    r = apply_termine(termine_html=None, karte_datum="Di. 1.09.2026 19:30 Uhr")
    assert r.start == "2026-09-01T19:30:00+02:00"
    assert r.ende is None


def test_karte_datum_ignores_weitere_daten_noise():
    r = apply_termine(
        termine_html=None,
        karte_datum="Mo. 31.08.2026\n+ weitere Daten\n18:00 –19:00 Uhr",
    )
    assert r.start == "2026-08-31T18:00:00+02:00"
    assert r.ende == "2026-08-31T19:00:00+02:00"


def test_popover_beats_karte_datum():
    r = apply_termine(
        termine_html=TABLE_ONE,
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende == "2026-08-31T11:15:00+02:00"


def test_series_popover_ignores_karte_datum():
    r = apply_termine(
        termine_html=TABLE_RHYTHM,
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start is None
    assert r.wiederholung == "montags 10:15–11:15 · 3 Termine"


def test_nextdate2_beats_karte_datum():
    r = apply_termine(
        termine_html=None,
        nextdate2="2026-08-31T10:15:00",
        karte_datum="Di. 1.09.2026 19:30 –21:30 Uhr",
    )
    assert r.start == "2026-08-31T10:15:00+02:00"
    assert r.ende is None


def test_unparseable_karte_datum_raises():
    with pytest.raises(TerminError):
        apply_termine(termine_html=None, karte_datum="nach Absprache")
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/transform/test_termine.py::test_karte_datum_summer_one_off -v`  
Expected: FAIL (`karte_datum` unexpected / still `TerminError`)

- [ ] **Step 3: Minimal implementation**

In `termine.py`:

1. Add kw-only arg `karte_datum: str | None = None` to `apply_termine`.
2. After nextdate fallback fails, call `_parse_karte_datum(karte_datum)`.
3. On success return `TerminResult(start=..., ende=..., wiederholung=None)` using `_combine`.
4. Regex: optional weekday, date `%d.%m.%Y` via flexible `D.M.YYYY`, start `HH:MM`, optional end; allow whitespace / “weitere Daten” between date and times by searching date then time-range in the string (or one regex with `.*?`).

Suggested regex shape:

```python
_KARTE_DATE = re.compile(
    r"(?P<day>\d{1,2})\.(?P<month>\d{1,2})\.(?P<year>\d{4})"
)
# reuse _TIME_RANGE on the full text after finding the date
```

Parse date with `datetime(year, month, day)` (not `strptime` with zero-padded requirement — live cards use `1.09.2026`).

- [ ] **Step 4: Run full termin tests**

Run: `uv run --project core pytest core/tests/transform/test_termine.py -v`  
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add core/tests/transform/test_termine.py core/src/chreisplus/transform/termine.py
git commit -m "$(cat <<'EOF'
feat: parse karte_datum as last-resort GZ one-off

Recover listing cards without a termine popover by reading the
filter-date card text into Zurich start/ende.
EOF
)"
```

---

### Task 2: Pipeline wiring + YAML selector

**Files:**
- Modify: `core/tests/transform/test_pipeline.py`
- Modify: `core/src/chreisplus/transform/pipeline.py`
- Modify: `instance-zuerich/quellen/gz-zh.yml`

**Interfaces:**
- Consumes: `apply_termine(..., karte_datum=)` from Task 1
- Produces: `transform_record` applies termine when raw contains `karte_datum`; `gz-zh.yml` selects `.filter-date`

- [ ] **Step 1: Write failing pipeline test**

Append to `core/tests/transform/test_pipeline.py` (mirror `test_pipeline_uses_nextdate2_without_termine_table`):

```python
def test_pipeline_uses_karte_datum_without_termine_table():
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
        "karte_datum": "Mo. 31.08.2026 18:00 –19:00 Uhr",
    }

    result = transform_record(
        raw,
        source,
        INSTANCE,
        now_iso="2026-08-31T12:00:00+02:00",
    )

    assert not isinstance(result, TransformError), result
    assert result["start"] == "2026-08-31T18:00:00+02:00"
    assert result["ende"] == "2026-08-31T19:00:00+02:00"
    assert result["wiederholung"] is None
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/transform/test_pipeline.py::test_pipeline_uses_karte_datum_without_termine_table -v`  
Expected: FAIL (termine block not entered / no start)

- [ ] **Step 3: Wire pipeline + YAML**

In `pipeline.py` change the trigger and call:

```python
if any(key in raw for key in ("termine_html", "nextdate2", "nextdate", "karte_datum")):
    try:
        termine = apply_termine(
            termine_html=raw.get("termine_html"),
            nextdate2=raw.get("nextdate2"),
            nextdate=raw.get("nextdate"),
            karte_datum=raw.get("karte_datum"),
        )
```

In `instance-zuerich/quellen/gz-zh.yml` selectors, add:

```yaml
  karte_datum: .filter-date
```

- [ ] **Step 4: Run tests**

Run: `uv run --project core pytest core/tests/transform/test_termine.py core/tests/transform/test_pipeline.py -v`  
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add core/tests/transform/test_pipeline.py core/src/chreisplus/transform/pipeline.py instance-zuerich/quellen/gz-zh.yml
git commit -m "$(cat <<'EOF'
feat: wire karte_datum selector through GZ pipeline

Extract .filter-date on gz-zh and pass it into apply_termine.
EOF
)"
```

---

## Spec coverage (self-review)

| Spec requirement | Task |
|------------------|------|
| YAML `karte_datum: .filter-date` | 2 |
| Last resort after popover + nextdate* | 1 |
| One-off Zurich start/ende | 1 |
| Priority popover / nextdate | 1 |
| Unparseable → TerminError | 1 |
| Pipeline trigger + pass-through | 2 |
| Acceptance tests §7.1–7.8 | 1 + 2 |
| No core/web | — |
