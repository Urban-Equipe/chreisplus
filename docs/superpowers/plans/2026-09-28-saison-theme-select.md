# Saison theme select Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a PocketBase admin choose Frühling, Sommer, Herbst, or Winter, and have the next rebuild paint the public site with that season’s colors from `theme.yml`.

**Architecture:** An admin-only `saison` collection stores one season key per instance directory. Changing it POSTs the existing `QUELLEN_REBUILD_URL`, which runs `docs/deploy/rebuild-site.sh`. Before the Astro build, `chreisplus saison` writes `state/saison.json`. `loadTheme` uses that key when it is valid and otherwise keeps `theme.yml` `active_season`. Palettes stay in `theme.yml`.

**Tech Stack:** PocketBase 0.40.2 JS migrations and hooks, Python 3.12 (`uv`, pytest, PyYAML, stdlib `urllib`), Astro/TypeScript (Vitest).

## Global Constraints

- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- PocketBase stays pinned to v0.40.2.
- Do not add hosted services beyond the existing PocketBase.
- Do not edit hex colors, logos, or fonts from Admin.
- Do not rewrite `active_season` inside `theme.yml`.
- No public or end-user season toggle, and no second rebuild URL.
- Python PocketBase HTTP does not go through `adapters/http.py`.
- The four season keys are exactly `fruehling`, `sommer`, `herbst`, `winter`.
- Caution text, exact: `Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.`
- Create does not POST a rebuild. Update POSTs only when `saison` changed.
- No `PB_API_TOKEN`: do not call HTTP; delete `state/saison.json` unless `--dry-run`.
- Token set and PocketBase down, or a season outside the four keys: do not write the snapshot; exit 1; do not switch `current/`.

---

### Task 1: `saison` collection migration

**Files:**
- Create: `core/pocketbase/pb_migrations/1790583780_saison.js`
- Test: `core/web/test/saison-migration.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: collection `saison` with null API rules, fields `hinweis` (text, max 500, first), `instance` (text, required), `saison` (select, required, `maxSelect: 1`, values `fruehling` | `sommer` | `herbst` | `winter`), autodate `created`/`updated`, unique index `idx_saison_instance` on `instance`

- [ ] **Step 1: Write the failing test**

Create `core/web/test/saison-migration.test.ts`:

```typescript
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

describe("saison migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1790583780_saison.js"),
    "utf8",
  );

  it("is admin-only with one season select per instance", () => {
    expect(source).toContain('name: "saison"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    const hinweisAt = source.indexOf('name: "hinweis"');
    const instanceAt = source.indexOf('name: "instance"');
    const saisonAt = source.indexOf('name: "saison"');
    expect(hinweisAt).toBeGreaterThan(0);
    expect(hinweisAt).toBeLessThan(instanceAt);
    expect(instanceAt).toBeLessThan(saisonAt);
    expect(source).toMatch(/name: "hinweis"[\s\S]{0,80}max:\s*500/);
    expect(source).toMatch(/name: "saison"[\s\S]{0,200}maxSelect:\s*1/);
    expect(source).toContain(
      'values: ["fruehling", "sommer", "herbst", "winter"]',
    );
    expect(source).toContain("idx_saison_instance");
    expect(source).toContain(
      "CREATE UNIQUE INDEX idx_saison_instance ON saison (instance)",
    );
    expect(source).toContain('name: "created"');
    expect(source).toContain('name: "updated"');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/saison-migration.test.ts`

Expected: FAIL because `1790583780_saison.js` does not exist.

- [ ] **Step 3: Write the migration**

Create `core/pocketbase/pb_migrations/1790583780_saison.js`:

```javascript
migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "saison",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          name: "hinweis",
          type: "text",
          max: 500,
        },
        {
          name: "instance",
          type: "text",
          required: true,
        },
        {
          name: "saison",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["fruehling", "sommer", "herbst", "winter"],
        },
        {
          name: "created",
          type: "autodate",
          system: true,
          onCreate: true,
          onUpdate: false,
        },
        {
          name: "updated",
          type: "autodate",
          system: true,
          onCreate: true,
          onUpdate: true,
        },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_saison_instance ON saison (instance)",
      ],
    });
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("saison");
    app.delete(collection);
  },
);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd core/web && npm test -- test/saison-migration.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_migrations/1790583780_saison.js core/web/test/saison-migration.test.ts
git commit -m "$(cat <<'EOF'
feat(pb): add admin-only saison collection

EOF
)"
```

---

### Task 2: Freeze the caution and POST the existing rebuild URL

**Files:**
- Create: `core/pocketbase/pb_hooks/saison.pb.js`
- Modify: `core/web/test/saison-migration.test.ts`

**Interfaces:**
- Consumes: collection `saison` from Task 1
- Produces: hook that sets `hinweis` to the Global Constraints caution on create and update; `onRecordAfterUpdateSuccess` POSTs `QUELLEN_REBUILD_URL` with optional `Authorization: Bearer <QUELLEN_REBUILD_TOKEN>` and body `{"reason":"saison","instance":"<instance>","saison":"<saison>"}` only when `original().getString("saison")` differs from the saved value

- [ ] **Step 1: Write the failing test**

Append to `core/web/test/saison-migration.test.ts`:

```typescript
const SAISON_HINWEIS =
  "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

describe("saison hooks", () => {
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/saison.pb.js"),
    "utf8",
  );

  it("freezes the caution copy on create and update", () => {
    expect(hook).toContain("onRecordCreate");
    expect(hook).toContain("onRecordUpdate");
    expect(hook).toContain(SAISON_HINWEIS);
    expect(hook).toMatch(/e\.record\.set\(\s*"hinweis"/);
    expect(Buffer.byteLength(SAISON_HINWEIS, "utf8")).toBeLessThanOrEqual(500);
  });

  it("does not POST a rebuild when creating a row", () => {
    const createHook = hook.slice(
      hook.indexOf("onRecordCreate"),
      hook.indexOf("onRecordUpdate"),
    );
    expect(createHook).toContain("e.record.set(");
    expect(createHook).toContain(SAISON_HINWEIS);
    expect(createHook).toContain("e.next()");
    expect(createHook).not.toContain("$http");
    expect(createHook).not.toContain("original()");
  });

  it("posts the rebuild URL only when saison changes", () => {
    expect(hook).toContain("onRecordAfterUpdateSuccess");
    expect(hook).toContain("QUELLEN_REBUILD_URL");
    expect(hook).toContain("QUELLEN_REBUILD_TOKEN");
    expect(hook).toContain("$http.send");
    expect(hook).toContain('reason: "saison"');
    expect(hook).toContain('getString("saison")');
    expect(hook).toContain('getString("instance")');
    expect(hook).toContain("original()");
    expect(hook).toContain("if (!saisonChanged)");
    expect(hook).not.toContain("quellen.aktiv");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/saison-migration.test.ts`

Expected: FAIL because `pb_hooks/saison.pb.js` does not exist.

- [ ] **Step 3: Write the hook**

Create `core/pocketbase/pb_hooks/saison.pb.js`. Inline the caution string inside each callback (PocketBase JSVM does not close over file-level consts):

```javascript
onRecordCreate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "saison");

onRecordUpdate((e) => {
  e.record.set(
    "hinweis",
    "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
  );

  e.next();
}, "saison");

onRecordAfterUpdateSuccess((e) => {
  const original =
    typeof e.record.original === "function" ? e.record.original() : null;
  const saisonChanged =
    original &&
    original.getString("saison") !== e.record.getString("saison");
  e.next();
  if (!saisonChanged) {
    return;
  }
  const url = $os.getenv("QUELLEN_REBUILD_URL");
  if (!url) {
    return;
  }
  const headers = { "Content-Type": "application/json" };
  const token = $os.getenv("QUELLEN_REBUILD_TOKEN");
  if (token) {
    headers.Authorization = "Bearer " + token;
  }
  try {
    $http.send({
      url: url,
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        reason: "saison",
        instance: e.record.getString("instance"),
        saison: e.record.getString("saison"),
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the season is already saved.
  }
}, "saison");
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd core/web && npm test -- test/saison-migration.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_hooks/saison.pb.js core/web/test/saison-migration.test.ts
git commit -m "$(cat <<'EOF'
feat(pb): rebuild the site when the season changes

EOF
)"
```

---

### Task 3: Sync the season into `state/saison.json`

**Files:**
- Create: `core/src/chreisplus/saison.py`
- Create: `core/tests/test_saison.py`
- Modify: `core/src/chreisplus/cli.py`

**Interfaces:**
- Consumes: `theme.yml` key `active_season`; PocketBase collection `saison`
- Produces:
  - `SEASON_KEYS: tuple[str, str, str, str]` = `("fruehling", "sommer", "herbst", "winter")`
  - `class SaisonSyncResult` with `ok: bool`, `saison: str | None = None`, `error: str | None = None`
  - `sync_saison(instance_dir: Path, *, dry_run: bool = False, environ: Mapping[str, str] | None = None, urlopen: UrlOpen | None = None) -> SaisonSyncResult`
  - `snapshot_path(instance_dir: Path) -> Path` → `{instance}/state/saison.json`
  - CLI: `chreisplus saison --instance <path>` exits 0 when `result.ok` else 1

- [ ] **Step 1: Write the failing tests**

Create `core/tests/test_saison.py`:

```python
import json
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request

from chreisplus.saison import SaisonSyncResult, snapshot_path, sync_saison

THEME = """\
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
seasons:
  fruehling:
    types: { aktivitaet: "#FBC707", ressource: "#33BBB4", treffpunkt: "#F89A83" }
  sommer:
    types: { aktivitaet: "#F799D1", ressource: "#6A7D98", treffpunkt: "#A884C1" }
  herbst:
    types: { aktivitaet: "#F1471D", ressource: "#305C13", treffpunkt: "#F9A70D" }
  winter:
    types: { aktivitaet: "#EC008C", ressource: "#2E3192", treffpunkt: "#771014" }
"""


def _instance(path: Path, theme: str | None = THEME) -> Path:
    path.mkdir(parents=True)
    if theme is not None:
        (path / "theme.yml").write_text(theme, encoding="utf-8")
    return path


class FakeResponse:
    def __init__(self, payload: dict):
        self._body = json.dumps(payload).encode()

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class FakePB:
    def __init__(self, rows: list[dict] | None = None):
        self.rows = list(rows or [])
        self.calls: list[Request] = []

    def __call__(self, req: Request, timeout=None):
        self.calls.append(req)
        method = req.get_method()
        if method == "GET":
            return FakeResponse(
                {"items": list(self.rows), "totalItems": len(self.rows)}
            )
        if method == "POST":
            body = json.loads(req.data.decode())
            assert "hinweis" not in body
            row = {"id": "rec1", **body}
            self.rows.append(row)
            return FakeResponse(row)
        if method == "PATCH":
            raise AssertionError("saison sync must not PATCH")
        raise AssertionError(f"unexpected {method}")


def test_no_token_removes_leftover_snapshot(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    path = snapshot_path(instance)
    path.parent.mkdir(parents=True)
    path.write_text('{"instance":"inst","saison":"sommer"}\n', encoding="utf-8")

    result = sync_saison(instance, environ={})

    assert result == SaisonSyncResult(ok=True, saison=None)
    assert not path.exists()


def test_dry_run_without_token_leaves_snapshot(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    path = snapshot_path(instance)
    path.parent.mkdir(parents=True)
    path.write_text('{"instance":"inst","saison":"sommer"}\n', encoding="utf-8")

    result = sync_saison(instance, dry_run=True, environ={})

    assert result.ok is True
    assert path.is_file()


def test_creates_missing_row_from_theme_yml(tmp_path: Path):
    instance = _instance(tmp_path / "beispiel-stadt")
    fake = FakePB([])

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=fake
    )

    assert result.ok is True
    assert result.saison == "herbst"
    posted = json.loads(
        next(c.data for c in fake.calls if c.get_method() == "POST").decode()
    )
    assert posted == {"instance": "beispiel-stadt", "saison": "herbst"}
    payload = json.loads(snapshot_path(instance).read_text(encoding="utf-8"))
    assert payload == {"instance": "beispiel-stadt", "saison": "herbst"}


def test_does_not_overwrite_existing_saison(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    fake = FakePB(
        [{"id": "rec1", "instance": "inst", "saison": "sommer"}]
    )

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=fake
    )

    assert result.ok is True
    assert result.saison == "sommer"
    assert all(c.get_method() == "GET" for c in fake.calls)
    payload = json.loads(snapshot_path(instance).read_text(encoding="utf-8"))
    assert payload["saison"] == "sommer"


def test_pb_down_leaves_snapshot_bytes(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    path = snapshot_path(instance)
    path.parent.mkdir(parents=True)
    original = '{"instance":"inst","saison":"winter"}\n'
    path.write_text(original, encoding="utf-8")

    def boom(req, timeout=None):
        raise URLError("down")

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=boom
    )

    assert result.ok is False
    assert path.read_text(encoding="utf-8") == original


def test_invalid_stored_saison_does_not_write(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    fake = FakePB([{"id": "rec1", "instance": "inst", "saison": "banana"}])

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=fake
    )

    assert result.ok is False
    assert not snapshot_path(instance).exists()


def test_missing_theme_when_create_required_fails(tmp_path: Path):
    instance = _instance(tmp_path / "inst", theme=None)
    fake = FakePB([])

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=fake
    )

    assert result.ok is False
    assert not any(c.get_method() == "POST" for c in fake.calls)
    assert not snapshot_path(instance).exists()


def test_duplicate_rows_fail_without_writing(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    fake = FakePB(
        [
            {"id": "a", "instance": "inst", "saison": "sommer"},
            {"id": "b", "instance": "inst", "saison": "winter"},
        ]
    )

    result = sync_saison(
        instance, environ={"PB_API_TOKEN": "tok"}, urlopen=fake
    )

    assert result.ok is False
    assert not snapshot_path(instance).exists()


def test_dry_run_with_token_does_not_write_snapshot(tmp_path: Path):
    instance = _instance(tmp_path / "inst")
    fake = FakePB([{"id": "rec1", "instance": "inst", "saison": "winter"}])

    result = sync_saison(
        instance,
        dry_run=True,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )

    assert result.ok is True
    assert result.saison == "winter"
    assert not snapshot_path(instance).exists()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_saison.py -v`

Expected: FAIL with `ModuleNotFoundError: No module named 'chreisplus.saison'`

- [ ] **Step 3: Implement `saison.py`**

Create `core/src/chreisplus/saison.py`:

```python
from __future__ import annotations

import json
import os
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request
from urllib.request import urlopen as stdlib_urlopen

import yaml

from chreisplus.store.serialize import write_json

UrlOpen = Callable[..., object]

DEFAULT_PB_URL = "http://127.0.0.1:8090"
DEFAULT_COLLECTION = "saison"
SEASON_KEYS = ("fruehling", "sommer", "herbst", "winter")


@dataclass(frozen=True)
class SaisonEnv:
    pb_url: str
    pb_token: str
    pb_collection: str


@dataclass(frozen=True)
class SaisonSyncResult:
    ok: bool
    saison: str | None = None
    error: str | None = None


def read_saison_env(environ: Mapping[str, str]) -> SaisonEnv | None:
    token = environ.get("PB_API_TOKEN", "").strip()
    if not token:
        return None
    return SaisonEnv(
        pb_url=environ.get("PB_URL", DEFAULT_PB_URL).strip() or DEFAULT_PB_URL,
        pb_token=token,
        pb_collection=(
            environ.get("PB_SAISON_COLLECTION", DEFAULT_COLLECTION).strip()
            or DEFAULT_COLLECTION
        ),
    )


def escape_filter_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def snapshot_path(instance_dir: Path) -> Path:
    return instance_dir / "state" / "saison.json"


def read_theme_active_season(instance_dir: Path) -> str | None:
    path = instance_dir / "theme.yml"
    if not path.is_file():
        return None
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError:
        return None
    if not isinstance(raw, dict):
        return None
    season = raw.get("active_season")
    if season not in SEASON_KEYS:
        return None
    return str(season)


def _pb_json(
    url: str,
    *,
    token: str,
    method: str = "GET",
    payload: dict | None = None,
    urlopen: UrlOpen,
) -> dict:
    data = None if payload is None else json.dumps(payload).encode()
    headers = {"Authorization": token, "Accept": "application/json"}
    if payload is not None:
        headers["Content-Type"] = "application/json"
    req = Request(url, data=data, method=method, headers=headers)
    try:
        with urlopen(req, timeout=30) as resp:
            raw = resp.read()
    except HTTPError as exc:
        detail = exc.read().decode(errors="replace")
        raise ValueError(f"HTTP {exc.code}: {detail}") from exc
    return json.loads(raw.decode()) if raw else {}


def sync_saison(
    instance_dir: Path,
    *,
    dry_run: bool = False,
    environ: Mapping[str, str] | None = None,
    urlopen: UrlOpen | None = None,
) -> SaisonSyncResult:
    env_map = os.environ if environ is None else environ
    opener = stdlib_urlopen if urlopen is None else urlopen
    pb = read_saison_env(env_map)
    path = snapshot_path(instance_dir)
    if pb is None:
        if not dry_run and path.is_file():
            path.unlink()
        return SaisonSyncResult(ok=True, saison=None)

    try:
        instance_name = instance_dir.name
        base = pb.pb_url.rstrip("/")
        col = pb.pb_collection
        filt = f'instance = "{escape_filter_value(instance_name)}"'
        list_url = f"{base}/api/collections/{col}/records?" + urlencode(
            {"page": 1, "perPage": 2, "filter": filt}
        )
        listed = _pb_json(list_url, token=pb.pb_token, urlopen=opener)
        items = listed.get("items") or []
        if len(items) > 1:
            return SaisonSyncResult(ok=False, error="duplicate saison row")
        if len(items) == 0:
            seeded = read_theme_active_season(instance_dir)
            if seeded is None:
                return SaisonSyncResult(ok=False, error="theme.yml active_season missing")
            created = _pb_json(
                f"{base}/api/collections/{col}/records",
                token=pb.pb_token,
                method="POST",
                payload={"instance": instance_name, "saison": seeded},
                urlopen=opener,
            )
            saison = created.get("saison", seeded)
        else:
            saison = items[0].get("saison")
        if saison not in SEASON_KEYS:
            return SaisonSyncResult(ok=False, error="invalid saison")
        if not dry_run:
            write_json(path, {"instance": instance_name, "saison": saison})
        return SaisonSyncResult(ok=True, saison=str(saison))
    except (
        URLError,
        HTTPError,
        TimeoutError,
        OSError,
        json.JSONDecodeError,
        KeyError,
        TypeError,
        ValueError,
    ) as exc:
        return SaisonSyncResult(ok=False, error=str(exc))
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_saison.py -v`

Expected: PASS

- [ ] **Step 5: Wire the CLI**

In `core/src/chreisplus/cli.py`, import `sync_saison` and add a subcommand next to `quellen-aktiv`:

```python
from chreisplus.saison import sync_saison
```

```python
    saison_p = sub.add_parser(
        "saison", help="Sync the live season and write the snapshot"
    )
    saison_p.add_argument("--instance", type=Path, required=True)
```

After the `quellen-aktiv` branch and before `run(`:

```python
    if args.command == "saison":
        result = sync_saison(args.instance)
        raise SystemExit(0 if result.ok else 1)
```

- [ ] **Step 6: Add the CLI test**

Append to `core/tests/test_cli.py`:

```python
def test_cli_saison_without_token_exits_0(tmp_path: Path):
    instance = tmp_path / "inst"
    instance.mkdir()
    (instance / "theme.yml").write_text(
        "active_season: herbst\n", encoding="utf-8"
    )

    with pytest.raises(SystemExit) as exc:
        main(["saison", "--instance", str(instance)])

    assert exc.value.code == 0
    assert not (instance / "state" / "saison.json").exists()
```

`pytest` is already imported in that file.

- [ ] **Step 7: Run the CLI test**

Run: `uv run --project core pytest core/tests/test_cli.py::test_cli_saison_without_token_exits_0 core/tests/test_saison.py -v`

Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add core/src/chreisplus/saison.py core/src/chreisplus/cli.py core/tests/test_saison.py core/tests/test_cli.py
git commit -m "$(cat <<'EOF'
feat(pipeline): snapshot the live season from PocketBase

EOF
)"
```

---

### Task 4: Fail the harvest when the season sync fails

**Files:**
- Modify: `core/src/chreisplus/runner.py` (import near line 38; sync block at lines 146–162)
- Test: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `sync_saison(instance_dir, dry_run=...) -> SaisonSyncResult` from Task 3; existing `sync_quellen_aktiv`
- Produces: `run()` calls `sync_saison` only after Quellen sync succeeded, passes `dry_run`, and on `ok is False` returns `(1, report)` before `load_members`. Both failure paths call one helper, `_skip_all_pocketbase_unavailable(instance_dir, started, dry_run) -> tuple[int, dict]`, which builds the all-skipped `pocketbase unavailable` report. Do not paste that block twice.

- [ ] **Step 1: Write the failing test**

Add the import in `core/tests/test_runner.py`:

```python
from chreisplus.saison import SaisonSyncResult
```

Add this test after `test_pocketbase_unavailable_skips_all_and_exits_1`:

```python
def test_saison_sync_failure_skips_all_and_exits_1(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=True, aktiv={"orte": True}),
    )
    monkeypatch.setattr(
        "chreisplus.runner.sync_saison",
        lambda *args, **kwargs: SaisonSyncResult(ok=False, error="down"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "pocketbase unavailable"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run --project core pytest core/tests/test_runner.py::test_saison_sync_failure_skips_all_and_exits_1 -v`

Expected: FAIL because `chreisplus.runner.sync_saison` does not exist (AttributeError on monkeypatch, or the run fetches `orte` and exits 0).

- [ ] **Step 3: Call saison sync before fetch**

In `core/src/chreisplus/runner.py` add:

```python
from chreisplus.saison import sync_saison
```

Extract the existing Quellen failure block into one function in `runner.py` and use it for both failures. Do not leave two copies of the loop.

```python
def _skip_all_pocketbase_unavailable(
    instance_dir: Path, started: float, dry_run: bool
) -> tuple[int, dict]:
    entries = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        entries.append(
            source_report(
                id=path.stem,
                status="skipped",
                skip_reason="pocketbase unavailable",
            )
        )
    report = build_report(entries, time.perf_counter() - started)
    if dry_run:
        sys.stdout.write(dumps_report(report))
    else:
        write_json(instance_dir / RUN_REPORT_PATH, report)
    return 1, report
```

Replace the Quellen failure body with `return _skip_all_pocketbase_unavailable(instance_dir, started, dry_run)`. Immediately after that return, and before `members = load_members(...)`, insert:

```python
    saison = sync_saison(instance_dir, dry_run=dry_run)
    if not saison.ok:
        return _skip_all_pocketbase_unavailable(instance_dir, started, dry_run)
```

Do not call `sync_saison` when Quellen sync already failed.

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_runner.py::test_saison_sync_failure_skips_all_and_exits_1 core/tests/test_runner.py::test_pocketbase_unavailable_skips_all_and_exits_1 -v`

Expected: PASS. The PocketBase-unavailable test still returns before saison sync.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat(pipeline): stop the harvest when the season sync fails

EOF
)"
```

---

### Task 5: Apply the snapshot in `loadTheme`

**Files:**
- Create: `core/web/src/lib/theme/saison-snapshot.ts`
- Modify: `core/web/src/lib/theme/load-theme.ts`
- Test: `core/web/test/theme-saison.test.ts`

**Interfaces:**
- Consumes: `SEASON_KEYS` and `SeasonKey` from `core/web/src/lib/theme/types.ts`; `buildSnapshot` in `load-theme.ts`
- Produces: `loadSaisonSnapshot(instanceDir: string): SeasonKey | null`. `null` for a missing file, JSON parse error, non-object, missing or empty `instance`, `instance` other than the directory name, or `saison` outside the four keys. `loadTheme` uses that key’s `theme.seasons` fills when non-null. Invalid `theme.yml` still returns the monochrome fallback and ignores the snapshot.

- [ ] **Step 1: Write the failing test**

Create `core/web/test/theme-saison.test.ts`:

```typescript
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";

const dirs: string[] = [];
afterEach(() => {
  resetThemeCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const THEME = `
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
seasons:
  fruehling:
    types: { aktivitaet: "#FBC707", ressource: "#33BBB4", treffpunkt: "#F89A83" }
  sommer:
    types: { aktivitaet: "#F799D1", ressource: "#6A7D98", treffpunkt: "#A884C1" }
  herbst:
    types: { aktivitaet: "#F1471D", ressource: "#305C13", treffpunkt: "#F9A70D" }
  winter:
    types: { aktivitaet: "#EC008C", ressource: "#2E3192", treffpunkt: "#771014" }
`;

function tmpInstance(): string {
  const dir = mkdtempSync(join(tmpdir(), "cp-saison-"));
  dirs.push(dir);
  return dir;
}

function writeSnapshot(dir: string, body: string): void {
  mkdirSync(join(dir, "state"), { recursive: true });
  writeFileSync(join(dir, "state", "saison.json"), body, "utf8");
}

describe("loadTheme season snapshot", () => {
  it("uses a valid snapshot season and theme.yml fills", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "sommer" }),
    );

    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("sommer");
    expect(snap.types.aktivitaet.fill).toBe("#F799D1");
    expect(snap.types.ressource.fill).toBe("#6A7D98");
    expect(snap.types.treffpunkt.fill).toBe("#A884C1");
    expect(snap.neutrals.ink).toBe("#231F20");
  });

  it("keeps theme.yml active_season when the snapshot is missing", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");

    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#F1471D");
  });

  it("keeps theme.yml active_season for invalid JSON, an unknown season, or the wrong instance", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");
    writeSnapshot(dir, "{");
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");

    resetThemeCache();
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "banana" }),
    );
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");

    resetThemeCache();
    writeSnapshot(
      dir,
      JSON.stringify({ instance: "other", saison: "sommer" }),
    );
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");
  });

  it("stays monochrome when theme.yml is missing even if a snapshot exists", () => {
    const dir = tmpInstance();
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "sommer" }),
    );

    const snap = loadTheme(dir);

    expect(snap.source).toBe("fallback");
    expect(snap.types.aktivitaet.fill).toBe("#231F20");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/theme-saison.test.ts`

Expected: FAIL on the Sommer assertion (`activeSeason` is `herbst`).

- [ ] **Step 3: Read the snapshot and apply it**

Create `core/web/src/lib/theme/saison-snapshot.ts`:

```typescript
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { SEASON_KEYS, type SeasonKey } from "./types";

export function loadSaisonSnapshot(instanceDir: string): SeasonKey | null {
  const path = join(instanceDir, "state", "saison.json");
  if (!existsSync(path)) {
    return null;
  }
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return null;
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.instance !== "string" || rec.instance.length === 0) {
    return null;
  }
  if (rec.instance !== basename(instanceDir)) {
    return null;
  }
  if (typeof rec.saison !== "string") {
    return null;
  }
  if (!SEASON_KEYS.includes(rec.saison as SeasonKey)) {
    return null;
  }
  return rec.saison as SeasonKey;
}
```

In `core/web/src/lib/theme/load-theme.ts`, import the reader:

```typescript
import { loadSaisonSnapshot } from "./saison-snapshot";
```

`loadTheme` already passes `resolve(instanceDir)` into `loadThemeUncached`, so `basename(instanceDir)` inside the snapshot reader matches the directory name.

In `buildSnapshot`, replace `theme.active_season` with the snapshot when present:

```typescript
function buildSnapshot(instanceDir: string, theme: ThemeFile): ThemeSnapshot {
  const { ink, paper } = theme.neutrals;
  const activeSeason = loadSaisonSnapshot(instanceDir) ?? theme.active_season;
  const activeTypes = theme.seasons[activeSeason].types;
  const types = {} as ThemeSnapshot["types"];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    types[typeKey] = buildTypeColors(activeTypes[typeKey], ink, paper);
  }
  return {
    source: "instance",
    activeSeason,
    brand: {
      logoAccent: theme.brand?.logo_accent ?? DEFAULT_LOGO_ACCENT,
    },
    neutrals: theme.neutrals,
    types,
    assets: normalizeAssets(theme.assets),
    instanceDir,
  };
}
```

Leave `fallbackSnapshot` unchanged. Do not call `loadSaisonSnapshot` when `validateThemeFile` returns null.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/theme-saison.test.ts test/theme-load.test.ts test/theme-beispiel.test.ts`

Expected: PASS. `beispiel-stadt` stays Herbst because it has no `state/saison.json`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/theme/saison-snapshot.ts core/web/src/lib/theme/load-theme.ts core/web/test/theme-saison.test.ts
git commit -m "$(cat <<'EOF'
feat(web): paint the site with the snapshotted season

EOF
)"
```

---

### Task 6: Sync the season during a rebuild-only release

**Files:**
- Modify: `docs/deploy/rebuild-site.sh` (after the `quellen-aktiv` line, before `cd "$STAGED/core/web"`)
- Modify: `core/web/test/rebuild-site.test.ts`

**Interfaces:**
- Consumes: `chreisplus saison --instance <path>` from Task 3
- Produces: `rebuild-site.sh` runs `uv run --project "$STAGED/core" chreisplus saison --instance "$STAGED/instance"` after `quellen-aktiv` and before `npm ci`. `set -e` already stops the script before `ln -sfn` on a non-zero exit. `stage-release.sh` stays unchanged because `chreisplus run` calls `sync_saison`.

- [ ] **Step 1: Write the failing test**

Inside the existing `describe("rebuild-site.sh")` block in `core/web/test/rebuild-site.test.ts`, add:

```typescript
  it("syncs the season after quellen and before npm ci", () => {
    const quellenAt = script.indexOf("quellen-aktiv");
    const saisonAt = script.indexOf("chreisplus saison");
    const npmCiAt = script.indexOf("npm ci");
    expect(quellenAt).toBeGreaterThan(0);
    expect(saisonAt).toBeGreaterThan(quellenAt);
    expect(npmCiAt).toBeGreaterThan(saisonAt);
    expect(script).not.toMatch(/chreisplus run/);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: FAIL because `chreisplus saison` is absent (`saisonAt` is `-1`).

- [ ] **Step 3: Add the command**

In `docs/deploy/rebuild-site.sh`, after the `quellen-aktiv` line and before `cd "$STAGED/core/web"`:

```bash
  uv run --project "$STAGED/core" chreisplus quellen-aktiv --instance "$STAGED/instance"
  uv run --project "$STAGED/core" chreisplus saison --instance "$STAGED/instance"

  cd "$STAGED/core/web"
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add docs/deploy/rebuild-site.sh core/web/test/rebuild-site.test.ts
git commit -m "$(cat <<'EOF'
feat(deploy): apply the live season on rebuild-only releases

EOF
)"
```

---

### Task 7: Document the season select for operators

**Files:**
- Modify: `core/pocketbase/README.md` (after the Quellen on/off section, before the `abos` fields list)
- Modify: `README.md` (deployment paragraph that mentions `QUELLEN_REBUILD_URL`)
- Modify: `docs/ARCHITEKTUR.md` (PocketBase paragraph)
- Modify: `core/web/test/rebuild-site.test.ts` (`describe("operator docs")`)

**Interfaces:**
- Consumes: caution string and rebuild behavior from Tasks 2 and 6
- Produces: operator docs that name collection `saison`, the caution, `QUELLEN_REBUILD_URL`, and `state/saison.json`

- [ ] **Step 1: Write the failing test**

In `core/web/test/rebuild-site.test.ts`, add:

```typescript
const SAISON_HINWEIS =
  "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";
```

Extend the `operator docs` test:

```typescript
    expect(pocketbaseReadme).toContain("saison");
    expect(pocketbaseReadme).toContain(SAISON_HINWEIS);
    expect(pocketbaseReadme).toContain("QUELLEN_REBUILD_URL");
    expect(arch).toContain("state/saison.json");
    expect(rootReadme).toContain("chreisplus saison");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: FAIL because the README files do not mention `chreisplus saison` / `state/saison.json` / the season caution.

- [ ] **Step 3: Update the three docs**

In `core/pocketbase/README.md`, after the Quellen operator-smoke paragraph and before `` `abos` fields: ``, add:

```markdown
## Season (`saison`)

Admin-only collection with one row per instance directory name. The select
`saison` is `fruehling`, `sommer`, `herbst`, or `winter`. Colors stay in
`theme.yml`. The first sync creates the row from `active_season` and never
overwrites `saison` after that. Creating a row does not rebuild.

The first field, `hinweis`, is always:

Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.

Changing `saison` POSTs the same `QUELLEN_REBUILD_URL` (and optional
`QUELLEN_REBUILD_TOKEN`) as a Quellen `aktiv` toggle. The receiver runs
[`docs/deploy/rebuild-site.sh`](../../docs/deploy/rebuild-site.sh), which
runs `chreisplus saison` and then the site build. Until the new release is
live, the previous site stays visible.

If `QUELLEN_REBUILD_URL` is unset, the season still saves and the public site
waits for the next publish. The build reads `state/saison.json`. Without
`PB_API_TOKEN`, that file is removed and `theme.yml` `active_season` is used.

Operator smoke (not part of `pytest` / `npm test`): set Sommer, wait for the
rebuild, confirm the public type colors match the Sommer row in `theme.yml`,
set Herbst, and confirm the colors match Herbst again.
```

In `README.md`, immediately after the paragraph that ends with `Der PocketBase-Prozess benötigt `QUELLEN_REBUILD_URL`.`, add:

```markdown
Ein Wechsel der Saison in PocketBase (`saison`) startet dasselbe
[`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh). Das Skript
führt nach `chreisplus quellen-aktiv` auch `chreisplus saison` aus und
übernimmt die Farben der gewählten Saison aus `theme.yml`.
```

In `docs/ARCHITEKTUR.md`, extend the PocketBase paragraph so it also says the live season lives in PocketBase and the build reads `state/saison.json`. Keep the existing Quellen sentence. Resulting paragraph:

```markdown
PocketBase (`/pb/`) ist der beschreibbare Admin-/API-Pfad für Meldungen, Abos,
das Pipeline-Laufprotokoll `quellen_laeufe`, den Ein-/Aus-Schalter für Quellen
(`quellen`) und die aktive Saison (`saison`); Entitätsdaten und die öffentliche
Website bleiben dateibasiert. `state/quellen_aktiv.json` ist der veröffentlichte
Stand des Quellenschalters. `state/saison.json` ist die veröffentlichte Saison;
die Farbpaletten bleiben in `theme.yml`.
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/README.md README.md docs/ARCHITEKTUR.md core/web/test/rebuild-site.test.ts
git commit -m "$(cat <<'EOF'
docs: describe the PocketBase season select

EOF
)"
```
