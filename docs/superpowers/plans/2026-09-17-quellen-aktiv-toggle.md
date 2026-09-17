# Quellen aktiv toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin toggle a YAML source off (and on again) in PocketBase so crawls skip it and the next rebuild-only release hides its entries from HTML, search, and exports without editing Git.

**Architecture:** Admin-only `quellen` rows hold `aktiv`. Python sync upserts missing rows (seed from YAML), never overwrites `aktiv`, and writes `state/quellen_aktiv.json`. The runner skips offs; Astro `loadEntities` and Quellenverzeichnis filter on the snapshot. A PocketBase hook POSTs a rebuild-only atomic release when `aktiv` changes.

**Tech Stack:** Python 3.12, pytest, stdlib `urllib`, PocketBase 0.40.2 JS migrations/hooks, Astro 7, Vitest, bash `flock` + existing `ln -sfn` deploy.

## Global Constraints

- Spec copy is exact: `docs/superpowers/specs/2026-09-17-quellen-aktiv-toggle-design.md`.
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- No new Python dependencies. Do not send PocketBase HTTP through `adapters/http.py` (robots.txt).
- PocketBase holds the toggle only — never entity content.
- PocketBase bool `required` means “must be true”: do not set it on `aktiv`.
- Exact `hinweis` copy (German, frozen): `Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.`
- `--dry-run` writes nothing under `data/` or `state/` (including no snapshot) and triggers no rebuild.
- `--force` does not recrawl a source that is off in the effective map.
- Do not auto-edit `quellen/*.yml`. Do not delete disk JSON or `/bilder/`.
- Do not run `chreisplus run --force` from the toggle rebuild path.
- Do not modify or commit unrelated dirty files (`.impeccable/`, `DESIGN.md`, `docs/superpowers/plans/2026-09-17-organisation-eintragen.md`).

---

## File Map

- `core/pocketbase/pb_migrations/1789862400_quellen.js` — collection `quellen`
- `core/pocketbase/pb_hooks/quellen.pb.js` — freeze `hinweis`; POST rebuild on `aktiv` change
- `core/web/test/quellen-migration.test.ts` — migration + hook source contract
- `core/src/chreisplus/quellen_aktiv.py` — env, filter escape, PB HTTP, snapshot, `sync_quellen_aktiv`
- `core/tests/test_quellen_aktiv.py` — env, snapshot, upsert, PB-down
- `core/src/chreisplus/cli.py` — `quellen-aktiv` subcommand
- `core/tests/test_cli.py` — CLI exit codes
- `core/src/chreisplus/runner.py` — sync before fetch; skip; fail-closed exit 1
- `core/tests/test_runner.py` — overlay skip, PB-down, dry-run snapshot isolation
- `core/web/src/lib/quellen/aktiv.ts` — snapshot load + off-set
- `core/web/src/lib/load-entities.ts` — drop off sources
- `core/web/src/lib/quellen/register.ts` — directory uses snapshot when present
- `core/web/test/load-entities.test.ts` — off-set + malformed snapshot
- `core/web/test/quellen-register.test.ts` — snapshot vs YAML `aktiv`
- `core/web/test/export.test.ts` — exports omit off-source records
- `docs/deploy/rebuild-site.sh` — rebuild-only atomic release
- `core/web/test/rebuild-site.test.ts` — script contract
- `core/pocketbase/README.md`, `docs/ARCHITEKTUR.md`, `README.md` — operator notes

---

### Task 1: PocketBase collection `quellen`

**Files:**
- Create: `core/pocketbase/pb_migrations/1789862400_quellen.js`
- Test: `core/web/test/quellen-migration.test.ts`

**Interfaces:**
- Consumes: PocketBase 0.40.2 JS migration shape from `core/pocketbase/pb_migrations/1788868800_abos.js`
- Produces: collection `quellen` with all API rules `null`; unique index `idx_quellen_source` on `(instance, source_id)`; field order starting with `hinweis`

- [ ] **Step 1: Write the failing test**

Create `core/web/test/quellen-migration.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

const HINWEIS =
  "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

describe("quellen migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1789862400_quellen.js"),
    "utf8",
  );

  it("is admin-only with the toggle fields and unique instance+source_id", () => {
    expect(source).toContain('name: "quellen"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    const hinweisAt = source.indexOf('name: "hinweis"');
    const sourceIdAt = source.indexOf('name: "source_id"');
    expect(hinweisAt).toBeGreaterThan(0);
    expect(hinweisAt).toBeLessThan(sourceIdAt);
    expect(source).toContain('name: "instance"');
    expect(source).toContain('name: "name"');
    expect(source).toContain('name: "organisation"');
    expect(source).toContain('name: "aktiv"');
    expect(source).not.toMatch(/name: "aktiv"[\s\S]{0,120}required:\s*true/);
    expect(source).toContain("idx_quellen_source");
    expect(source).toContain(
      "CREATE UNIQUE INDEX idx_quellen_source ON quellen (instance, source_id)",
    );
    expect(source).not.toContain("titel");
    expect(source).not.toContain("beschreibung");
  });

  it("caps hinweis at 500", () => {
    expect(source).toMatch(/name: "hinweis"[\s\S]{0,80}max:\s*500/);
  });
});

export { HINWEIS };
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core/web && npm test -- test/quellen-migration.test.ts`

Expected: FAIL with `ENOENT` on `1789862400_quellen.js`.

- [ ] **Step 3: Write the migration**

Create `core/pocketbase/pb_migrations/1789862400_quellen.js`:

```js
migrate(
  (app) => {
    const collection = new Collection({
      type: "base",
      name: "quellen",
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
          name: "source_id",
          type: "text",
          required: true,
        },
        {
          name: "instance",
          type: "text",
          required: true,
        },
        {
          name: "name",
          type: "text",
          required: true,
        },
        {
          name: "organisation",
          type: "text",
          required: true,
        },
        {
          name: "aktiv",
          type: "bool",
          // PocketBase BoolField.required means "must be true".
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
        "CREATE UNIQUE INDEX idx_quellen_source ON quellen (instance, source_id)",
      ],
    });
    app.save(collection);
  },
  (app) => {
    const collection = app.findCollectionByNameOrId("quellen");
    app.delete(collection);
  },
);
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd core/web && npm test -- test/quellen-migration.test.ts`

Expected: PASS (the hook assertions are Task 2).

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_migrations/1789862400_quellen.js core/web/test/quellen-migration.test.ts
git commit -m "$(cat <<'EOF'
feat(pb): add admin-only quellen toggle collection

EOF
)"
```

---

### Task 2: Freeze hinweis and POST rebuild on aktiv change

**Files:**
- Create: `core/pocketbase/pb_hooks/quellen.pb.js`
- Modify: `core/web/test/quellen-migration.test.ts`

**Interfaces:**
- Consumes: exact `HINWEIS` string from Task 1 test export
- Produces: `onRecordCreate` / `onRecordUpdate` always set `hinweis`; `onRecordAfterUpdateSuccess` POSTs `QUELLEN_REBUILD_URL` only when `aktiv` changed

- [ ] **Step 1: Write the failing hook assertions**

Append to `core/web/test/quellen-migration.test.ts` (keep the existing `HINWEIS` export):

```ts
describe("quellen hooks", () => {
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/quellen.pb.js"),
    "utf8",
  );

  it("freezes the caution copy on create and update", () => {
    expect(hook).toContain("onRecordCreate");
    expect(hook).toContain("onRecordUpdate");
    expect(hook).toContain(HINWEIS);
    expect(hook).toContain('e.record.set("hinweis"');
  });

  it("posts the rebuild URL only when aktiv changes", () => {
    expect(hook).toContain("onRecordAfterUpdateSuccess");
    expect(hook).toContain("QUELLEN_REBUILD_URL");
    expect(hook).toContain("QUELLEN_REBUILD_TOKEN");
    expect(hook).toContain("$http.send");
    expect(hook).toContain("quellen.aktiv");
    expect(hook).toContain("getBool(\"aktiv\")");
    expect(hook).toContain("original()");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core/web && npm test -- test/quellen-migration.test.ts`

Expected: FAIL with `ENOENT` on `quellen.pb.js`.

- [ ] **Step 3: Write the hook**

Create `core/pocketbase/pb_hooks/quellen.pb.js`:

```js
// Frozen Admin caution. DRIFT GUARD: keep in sync with
// core/web/test/quellen-migration.test.ts HINWEIS.
var QUELLEN_HINWEIS =
  "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

onRecordCreate((e) => {
  e.record.set("hinweis", QUELLEN_HINWEIS);
  e.next();
}, "quellen");

onRecordUpdate((e) => {
  e.record.set("hinweis", QUELLEN_HINWEIS);
  e.next();
}, "quellen");

onRecordAfterUpdateSuccess((e) => {
  var original = e.record.original();
  var aktivChanged =
    original.getBool("aktiv") !== e.record.getBool("aktiv");
  e.next();
  if (!aktivChanged) {
    return;
  }
  var url = $os.getenv("QUELLEN_REBUILD_URL");
  if (!url) {
    return;
  }
  var headers = { "Content-Type": "application/json" };
  var token = $os.getenv("QUELLEN_REBUILD_TOKEN");
  if (token) {
    headers.Authorization = "Bearer " + token;
  }
  try {
    $http.send({
      url: url,
      method: "POST",
      headers: headers,
      body: JSON.stringify({
        reason: "quellen.aktiv",
        source_id: e.record.getString("source_id"),
        instance: e.record.getString("instance"),
      }),
      timeout: 30,
    });
  } catch (err) {
    // Fire-and-forget: the toggle is already saved.
  }
}, "quellen");
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd core/web && npm test -- test/quellen-migration.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/pocketbase/pb_hooks/quellen.pb.js core/web/test/quellen-migration.test.ts
git commit -m "$(cat <<'EOF'
feat(pb): warn on quellen toggle and POST rebuild URL

EOF
)"
```

---

### Task 3: Snapshot helpers and env

**Files:**
- Create: `core/src/chreisplus/quellen_aktiv.py`
- Test: `core/tests/test_quellen_aktiv.py`

**Interfaces:**
- Consumes: `chreisplus.store.serialize.write_json` / `dumps`
- Produces:
  - `SNAPSHOT_NAME = Path("state") / "quellen_aktiv.json"`
  - `DEFAULT_PB_URL = "http://127.0.0.1:8090"`
  - `DEFAULT_COLLECTION = "quellen"`
  - `@dataclass(frozen=True) class QuellenAktivEnv: pb_url: str; pb_token: str; pb_collection: str`
  - `@dataclass(frozen=True) class SyncResult: ok: bool; aktiv: dict[str, bool]; error: str | None = None`
  - `def read_quellen_aktiv_env(environ: Mapping[str, str]) -> QuellenAktivEnv | None`
  - `def escape_filter_value(value: str) -> str`
  - `def snapshot_path(instance_dir: Path) -> Path`
  - `def write_snapshot(instance_dir: Path, instance_name: str, aktiv: dict[str, bool]) -> None`
  - `def read_snapshot(instance_dir: Path) -> dict[str, bool] | None`

- [ ] **Step 1: Write the failing tests**

Create `core/tests/test_quellen_aktiv.py`:

```python
import json
from pathlib import Path

from chreisplus.quellen_aktiv import (
    DEFAULT_COLLECTION,
    DEFAULT_PB_URL,
    escape_filter_value,
    read_quellen_aktiv_env,
    read_snapshot,
    write_snapshot,
)


def test_read_env_none_without_token():
    assert read_quellen_aktiv_env({}) is None
    assert read_quellen_aktiv_env({"PB_API_TOKEN": "  "}) is None


def test_read_env_defaults():
    env = read_quellen_aktiv_env({"PB_API_TOKEN": "tok"})
    assert env is not None
    assert env.pb_token == "tok"
    assert env.pb_url == DEFAULT_PB_URL
    assert env.pb_collection == DEFAULT_COLLECTION


def test_read_env_overrides():
    env = read_quellen_aktiv_env(
        {
            "PB_API_TOKEN": "tok",
            "PB_URL": "http://pb.example:8090",
            "PB_QUELLEN_COLLECTION": "quellen_test",
        }
    )
    assert env is not None
    assert env.pb_url == "http://pb.example:8090"
    assert env.pb_collection == "quellen_test"


def test_escape_filter_value():
    assert escape_filter_value('a"b\\c') == 'a\\"b\\\\c'


def test_write_and_read_snapshot(tmp_path: Path):
    write_snapshot(tmp_path, "beispiel-stadt", {"kalender": True, "orte": False})
    path = tmp_path / "state" / "quellen_aktiv.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert payload == {
        "instance": "beispiel-stadt",
        "quellen": {"kalender": True, "orte": False},
    }
    assert read_snapshot(tmp_path) == {"kalender": True, "orte": False}


def test_read_snapshot_missing(tmp_path: Path):
    assert read_snapshot(tmp_path) is None
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_quellen_aktiv.py -v`

Expected: FAIL with `ModuleNotFoundError: No module named 'chreisplus.quellen_aktiv'`.

- [ ] **Step 3: Write minimal implementation**

Create `core/src/chreisplus/quellen_aktiv.py`:

```python
from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

from chreisplus.store.serialize import write_json

DEFAULT_PB_URL = "http://127.0.0.1:8090"
DEFAULT_COLLECTION = "quellen"
SNAPSHOT_NAME = Path("state") / "quellen_aktiv.json"


@dataclass(frozen=True)
class QuellenAktivEnv:
    pb_url: str
    pb_token: str
    pb_collection: str


@dataclass(frozen=True)
class SyncResult:
    ok: bool
    aktiv: dict[str, bool]
    error: str | None = None


def read_quellen_aktiv_env(environ: Mapping[str, str]) -> QuellenAktivEnv | None:
    token = environ.get("PB_API_TOKEN", "").strip()
    if not token:
        return None
    return QuellenAktivEnv(
        pb_url=environ.get("PB_URL", DEFAULT_PB_URL).strip() or DEFAULT_PB_URL,
        pb_token=token,
        pb_collection=(
            environ.get("PB_QUELLEN_COLLECTION", DEFAULT_COLLECTION).strip()
            or DEFAULT_COLLECTION
        ),
    )


def escape_filter_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def snapshot_path(instance_dir: Path) -> Path:
    return instance_dir / SNAPSHOT_NAME


def write_snapshot(
    instance_dir: Path, instance_name: str, aktiv: dict[str, bool]
) -> None:
    write_json(
        snapshot_path(instance_dir),
        {"instance": instance_name, "quellen": dict(aktiv)},
    )


def read_snapshot(instance_dir: Path) -> dict[str, bool] | None:
    path = snapshot_path(instance_dir)
    if not path.is_file():
        return None
    data = json.loads(path.read_text(encoding="utf-8"))
    quellen = data["quellen"]
    return {str(k): bool(v) for k, v in quellen.items()}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_quellen_aktiv.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/quellen_aktiv.py core/tests/test_quellen_aktiv.py
git commit -m "$(cat <<'EOF'
feat(core): add quellen aktiv snapshot helpers

EOF
)"
```

---

### Task 4: Sync YAML sources with PocketBase

**Files:**
- Modify: `core/src/chreisplus/quellen_aktiv.py`
- Modify: `core/tests/test_quellen_aktiv.py`

**Interfaces:**
- Consumes: Task 3 symbols; `load_quelle_file` from `chreisplus.register.loader`
- Produces: `def sync_quellen_aktiv(instance_dir: Path, *, dry_run: bool = False, environ: Mapping[str, str] | None = None, urlopen: Callable[..., object] | None = None) -> SyncResult`

`urlopen` must match `urllib.request.urlopen`: called as `urlopen(Request, timeout=30)` and used as a context manager whose `read()` returns bytes.

- [ ] **Step 1: Write the failing sync tests**

Append to `core/tests/test_quellen_aktiv.py`:

```python
import json
from io import BytesIO
from urllib.error import URLError
from urllib.request import Request

from chreisplus.quellen_aktiv import SyncResult, sync_quellen_aktiv

ORTE_YML = """\
id: orte
name: Test Orte
organisation:
  name: Test Org
adapter: rest
url: file:treffpunkte.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: true
"""

CRAWL_YML = """\
id: crawl-src
name: Crawl
organisation:
  name: Crawl Org
adapter: rest
url: file:unused.json
frequenz: taeglich
entitaet: treffpunkt
external_id: id
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
aktiv: false
"""


def _write_quellen(instance: Path, files: dict[str, str]) -> Path:
    (instance / "quellen").mkdir(parents=True)
    for name, body in files.items():
        (instance / "quellen" / name).write_text(body, encoding="utf-8")
    return instance


class FakeResponse:
    def __init__(self, payload: dict, status: int = 200):
        self._body = json.dumps(payload).encode()
        self.status = status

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
        url = req.full_url
        if method == "GET":
            return FakeResponse({"items": list(self.rows), "totalItems": len(self.rows)})
        if method == "POST":
            body = json.loads(req.data.decode())
            assert "hinweis" not in body
            row = {"id": "rec1", **body}
            self.rows.append(row)
            return FakeResponse(row)
        if method == "PATCH":
            body = json.loads(req.data.decode())
            assert "aktiv" not in body
            assert "hinweis" not in body
            self.rows[0] = {**self.rows[0], **body}
            return FakeResponse(self.rows[0])
        raise AssertionError(f"unexpected {method} {url}")


def test_sync_without_token_uses_yaml_and_writes_snapshot(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML, "crawl.yml": CRAWL_YML})
    result = sync_quellen_aktiv(instance, environ={})
    assert result == SyncResult(ok=True, aktiv={"crawl-src": False, "orte": True})
    assert read_snapshot(instance) == {"crawl-src": False, "orte": True}


def test_sync_dry_run_without_token_writes_nothing(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML})
    result = sync_quellen_aktiv(instance, dry_run=True, environ={})
    assert result.ok is True
    assert result.aktiv == {"orte": True}
    assert read_snapshot(instance) is None


def test_sync_creates_missing_row_from_yaml(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML})
    fake = FakePB([])
    result = sync_quellen_aktiv(
        instance,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert result.aktiv == {"orte": True}
    assert any(c.get_method() == "POST" for c in fake.calls)
    posted = json.loads(next(c.data for c in fake.calls if c.get_method() == "POST").decode())
    assert posted["aktiv"] is True
    assert posted["source_id"] == "orte"
    assert posted["instance"] == "inst"
    assert posted["name"] == "Test Orte"
    assert posted["organisation"] == "Test Org"
    assert "hinweis" not in posted
    assert read_snapshot(instance) == {"orte": True}


def test_sync_does_not_overwrite_existing_aktiv(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML})
    fake = FakePB(
        [
            {
                "id": "rec1",
                "source_id": "orte",
                "instance": "inst",
                "name": "Old Name",
                "organisation": "Test Org",
                "aktiv": False,
            }
        ]
    )
    result = sync_quellen_aktiv(
        instance,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert result.aktiv == {"orte": False}
    assert any(c.get_method() == "PATCH" for c in fake.calls)
    patched = json.loads(next(c.data for c in fake.calls if c.get_method() == "PATCH").decode())
    assert patched == {"name": "Test Orte"}
    assert "aktiv" not in patched
    assert result.aktiv["orte"] is False


def test_sync_token_set_pb_down_does_not_write_snapshot(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML})
    write_snapshot(instance, "inst", {"orte": True})
    before = (instance / "state" / "quellen_aktiv.json").read_bytes()

    def boom(req, timeout=None):
        raise URLError("down")

    result = sync_quellen_aktiv(
        instance,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=boom,
    )
    assert result.ok is False
    assert result.aktiv == {}
    assert (instance / "state" / "quellen_aktiv.json").read_bytes() == before
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_quellen_aktiv.py -v`

Expected: FAIL with `ImportError` / `sync_quellen_aktiv` missing.

- [ ] **Step 3: Implement sync**

At the top of `core/src/chreisplus/quellen_aktiv.py`, add `import os` and extend the `collections.abc` import to `Callable, Mapping`. Add:

```python
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen as stdlib_urlopen

from chreisplus.register.loader import load_quelle_file

UrlOpen = Callable[..., object]
```

Then append:

```python
def _load_sources(instance_dir: Path) -> list:
    sources = []
    for path in sorted(instance_dir.glob("quellen/*.yml")):
        try:
            sources.append(load_quelle_file(path))
        except Exception:
            continue
    return sources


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
    with urlopen(req, timeout=30) as resp:
        raw = resp.read()
    return json.loads(raw.decode()) if raw else {}


def sync_quellen_aktiv(
    instance_dir: Path,
    *,
    dry_run: bool = False,
    environ: Mapping[str, str] | None = None,
    urlopen: UrlOpen | None = None,
) -> SyncResult:
    env_map = os.environ if environ is None else environ
    opener = stdlib_urlopen if urlopen is None else urlopen
    sources = _load_sources(instance_dir)
    instance_name = instance_dir.name
    yaml_aktiv = {source.id: bool(source.aktiv) for source in sources}
    pb = read_quellen_aktiv_env(env_map)
    if pb is None:
        if not dry_run:
            write_snapshot(instance_dir, instance_name, yaml_aktiv)
        return SyncResult(ok=True, aktiv=yaml_aktiv)

    try:
        aktiv: dict[str, bool] = {}
        base = pb.pb_url.rstrip("/")
        col = pb.pb_collection
        for source in sources:
            org_name = str(source.organisation["name"])
            filt = (
                f'instance = "{escape_filter_value(instance_name)}" && '
                f'source_id = "{escape_filter_value(source.id)}"'
            )
            list_url = (
                f"{base}/api/collections/{col}/records?"
                + urlencode({"page": 1, "perPage": 2, "filter": filt})
            )
            listed = _pb_json(list_url, token=pb.pb_token, urlopen=opener)
            items = listed.get("items") or []
            if len(items) > 1:
                return SyncResult(ok=False, aktiv={}, error="duplicate quellen row")
            if len(items) == 0:
                created = _pb_json(
                    f"{base}/api/collections/{col}/records",
                    token=pb.pb_token,
                    method="POST",
                    payload={
                        "source_id": source.id,
                        "instance": instance_name,
                        "name": source.name,
                        "organisation": org_name,
                        "aktiv": bool(source.aktiv),
                    },
                    urlopen=opener,
                )
                aktiv[source.id] = bool(created.get("aktiv", source.aktiv))
                continue
            row = items[0]
            patch: dict[str, str] = {}
            if row.get("name") != source.name:
                patch["name"] = source.name
            if row.get("organisation") != org_name:
                patch["organisation"] = org_name
            if patch:
                _pb_json(
                    f"{base}/api/collections/{col}/records/{row['id']}",
                    token=pb.pb_token,
                    method="PATCH",
                    payload=patch,
                    urlopen=opener,
                )
            aktiv[source.id] = bool(row["aktiv"])
        if not dry_run:
            write_snapshot(instance_dir, instance_name, aktiv)
        return SyncResult(ok=True, aktiv=aktiv)
    except (URLError, HTTPError, TimeoutError, OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        return SyncResult(ok=False, aktiv={}, error=str(exc))
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `uv run --project core pytest core/tests/test_quellen_aktiv.py -v`

Expected: PASS. If `FakePB` GET returns every row regardless of filter, that is fine for these tests (one source per case, or create-only / single-row PATCH).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/quellen_aktiv.py core/tests/test_quellen_aktiv.py
git commit -m "$(cat <<'EOF'
feat(core): sync quellen aktiv flags from PocketBase

EOF
)"
```

---

### Task 5: CLI `quellen-aktiv`

**Files:**
- Modify: `core/src/chreisplus/cli.py`
- Modify: `core/tests/test_cli.py`

**Interfaces:**
- Consumes: `sync_quellen_aktiv(instance_dir) -> SyncResult`
- Produces: `chreisplus quellen-aktiv --instance <path>` exits `0` on `ok`, `1` otherwise

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/test_cli.py`:

```python
def test_cli_quellen_aktiv_writes_snapshot_without_token(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    with pytest.raises(SystemExit) as exc:
        main(["quellen-aktiv", "--instance", str(instance)])

    assert exc.value.code == 0
    payload = json.loads(
        (instance / "state" / "quellen_aktiv.json").read_text(encoding="utf-8")
    )
    assert payload["quellen"]["orte"] is True
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `uv run --project core pytest core/tests/test_cli.py::test_cli_quellen_aktiv_writes_snapshot_without_token -v`

Expected: FAIL (`invalid choice: 'quellen-aktiv'`).

- [ ] **Step 3: Implement the subcommand**

In `core/src/chreisplus/cli.py`, import `sync_quellen_aktiv` and add a subparser. Replace `main` so `quellen-aktiv` does not call `run`:

```python
from chreisplus.quellen_aktiv import sync_quellen_aktiv
from chreisplus.runner import run


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="chreisplus")
    sub = parser.add_subparsers(dest="command", required=True)
    run_p = sub.add_parser("run", help="Run the pipeline for an instance")
    run_p.add_argument("--instance", type=Path, required=True)
    run_p.add_argument("--force", action="store_true")
    run_p.add_argument("--dry-run", action="store_true")
    aktiv_p = sub.add_parser(
        "quellen-aktiv", help="Sync source on/off flags and write the snapshot"
    )
    aktiv_p.add_argument("--instance", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.command == "quellen-aktiv":
        result = sync_quellen_aktiv(args.instance)
        raise SystemExit(0 if result.ok else 1)
    code, _report = run(
        args.instance,
        fixtures_dir=_FIXTURES_DIR,
        force=args.force,
        dry_run=args.dry_run,
    )
    raise SystemExit(code)
```

Keep the existing `_FIXTURES_DIR` and `if __name__` block.

- [ ] **Step 4: Run CLI tests**

Run: `uv run --project core pytest core/tests/test_cli.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/cli.py core/tests/test_cli.py
git commit -m "$(cat <<'EOF'
feat(core): add chreisplus quellen-aktiv command

EOF
)"
```

---

### Task 6: Runner uses the effective map

**Files:**
- Modify: `core/src/chreisplus/runner.py`
- Modify: `core/tests/test_runner.py`

**Interfaces:**
- Consumes: `sync_quellen_aktiv` → `SyncResult`
- Produces: skip `inactive` from `SyncResult.aktiv`; on `ok is False` every loaded YAML stem is `skipped` / `pocketbase unavailable` and `run()` returns `1` without fetching; `--dry-run` does not write the snapshot

- [ ] **Step 1: Write the failing tests**

Append to `core/tests/test_runner.py`:

```python
from chreisplus.quellen_aktiv import SyncResult


def test_inactive_from_overlay_skipped_with_force(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=True, aktiv={"orte": False}),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 0
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "inactive"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )


def test_pocketbase_unavailable_skips_all_and_exits_1(tmp_path: Path, monkeypatch):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)
    monkeypatch.setattr(
        "chreisplus.runner.sync_quellen_aktiv",
        lambda *args, **kwargs: SyncResult(ok=False, aktiv={}, error="down"),
    )

    code, report = run(instance, fixtures_dir=FIXTURES, force=True, now=NOW)

    assert code == 1
    src = source_by_id(report, "orte")
    assert src["status"] == "skipped"
    assert src["skip_reason"] == "pocketbase unavailable"
    assert not (instance / "data").exists() or not list(
        (instance / "data").rglob("*.json")
    )


def test_dry_run_does_not_write_quellen_aktiv_snapshot(tmp_path: Path):
    instance = seed_instance(tmp_path / "inst")
    write_quelle(instance, "orte.yml", ORTE_YML)

    code, report = run(
        instance, fixtures_dir=FIXTURES, force=True, dry_run=True, now=NOW
    )

    assert code == 0
    assert source_by_id(report, "orte")["status"] == "ok"
    assert not (instance / "state" / "quellen_aktiv.json").is_file()
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `uv run --project core pytest core/tests/test_runner.py::test_inactive_from_overlay_skipped_with_force core/tests/test_runner.py::test_pocketbase_unavailable_skips_all_and_exits_1 core/tests/test_runner.py::test_dry_run_does_not_write_quellen_aktiv_snapshot -v`

Expected: FAIL (overlay still crawls `orte`; PB-down still exit 0 / crawls).

- [ ] **Step 3: Wire sync into `run()`**

In `core/src/chreisplus/runner.py`:

1. Import `sync_quellen_aktiv`.
2. At the start of `run()`, after `http_config = load_http_config(...)`:

```python
    sync = sync_quellen_aktiv(instance_dir, dry_run=dry_run)
    if not sync.ok:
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

3. Pass `sync.aktiv` into `_run_source` (add parameter `aktiv_map: dict[str, bool]`).
4. Replace `if not source.aktiv:` with:

```python
    if not aktiv_map.get(source.id, source.aktiv):
```

Keep `skip_reason="inactive"`.

5. Pass `aktiv_map=sync.aktiv` from the existing `_run_source(...)` call.

- [ ] **Step 4: Run runner tests**

Run: `uv run --project core pytest core/tests/test_runner.py core/tests/test_cli.py -q`

Expected: PASS, including existing `test_inactive_skipped` (no token → YAML `aktiv: false`).

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/runner.py core/tests/test_runner.py
git commit -m "$(cat <<'EOF'
feat(core): skip crawls using PocketBase quellen aktiv

EOF
)"
```

---

### Task 7: Hide off sources in `loadEntities`

**Files:**
- Create: `core/web/src/lib/quellen/aktiv.ts`
- Modify: `core/web/src/lib/load-entities.ts`
- Modify: `core/web/test/load-entities.test.ts`
- Modify: `core/web/test/export.test.ts`

**Interfaces:**
- Consumes: `{instance}/state/quellen_aktiv.json`
- Produces:
  - `export type QuellenAktivSnapshot = { instance: string; quellen: Record<string, boolean> }`
  - `export function loadQuellenAktivSnapshot(instanceDir: string): QuellenAktivSnapshot | null`
  - `export function isQuelleOff(snapshot: QuellenAktivSnapshot | null, sourceId: string): boolean`
- `loadEntities` drops records when `isQuelleOff` is true. Missing snapshot → no extra hiding. Malformed file → throw.

- [ ] **Step 1: Write the failing tests**

Append to `core/web/test/load-entities.test.ts` (add `cpSync` to the existing `node:fs` import):

```ts
import { loadQuellenAktivSnapshot } from "../src/lib/quellen/aktiv";
import { cpSync } from "node:fs";

describe("quellen aktiv snapshot", () => {
  it("returns null when the snapshot file is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-no-snap-"));
    expect(loadQuellenAktivSnapshot(dir)).toBeNull();
  });

  it("throws on malformed snapshot", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-bad-snap-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(join(dir, "state", "quellen_aktiv.json"), "{\"nope\":true}", "utf8");
    expect(() => loadQuellenAktivSnapshot(dir)).toThrow(/quellen_aktiv/);
  });

  it("drops entities whose source is off", () => {
    resetEntityCache();
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-off-"));
    cpSync(mini, dir, { recursive: true });
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "mini", quellen: { "src-a": false } }),
      "utf8",
    );
    expect(loadEntities(dir)).toEqual([]);
  });
});
```

Append to `core/web/test/export.test.ts` (add `cpSync` / `mkdirSync` if missing):

```ts
  it("omits records whose source is off in the snapshot", () => {
    resetEntityCache();
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-export-off-"));
    cpSync(mini, dir, { recursive: true });
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "mini", quellen: { "src-a": false } }),
      "utf8",
    );
    const files = buildExports({
      entities: loadEntities(dir),
      kategorien: loadKategorien(mini),
      quartiere: loadQuartiere(mini),
    });
    const all = files.get("export/aktivitaeten.ics") ?? "";
    expect(all).not.toContain("ak_kurs@chreisplus");
    const geo = JSON.parse(files.get("export/treffpunkte.geojson") ?? "{}");
    expect(geo.features ?? []).toEqual([]);
  });
```

Import `resetEntityCache` and `cpSync` in `export.test.ts`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/load-entities.test.ts test/export.test.ts`

Expected: FAIL (`Cannot find module` `quellen/aktiv` and/or entities still present).

- [ ] **Step 3: Implement helper and filter**

Create `core/web/src/lib/quellen/aktiv.ts`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type QuellenAktivSnapshot = {
  instance: string;
  quellen: Record<string, boolean>;
};

function parseJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error(`Invalid JSON in ${path}: ${err.message}`, { cause: err });
    }
    throw err;
  }
}

export function loadQuellenAktivSnapshot(
  instanceDir: string,
): QuellenAktivSnapshot | null {
  const path = join(instanceDir, "state", "quellen_aktiv.json");
  if (!existsSync(path)) {
    return null;
  }
  const data = parseJsonFile(path);
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`quellen_aktiv.json must be a mapping: ${path}`);
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.instance !== "string" || rec.instance.length === 0) {
    throw new Error(`quellen_aktiv.json missing instance: ${path}`);
  }
  const quellen = rec.quellen;
  if (quellen === null || typeof quellen !== "object" || Array.isArray(quellen)) {
    throw new Error(`quellen_aktiv.json missing quellen: ${path}`);
  }
  const map: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(quellen)) {
    if (typeof value !== "boolean") {
      throw new Error(`quellen_aktiv.json non-bool value for ${key}: ${path}`);
    }
    map[key] = value;
  }
  return { instance: rec.instance, quellen: map };
}

export function isQuelleOff(
  snapshot: QuellenAktivSnapshot | null,
  sourceId: string,
): boolean {
  if (snapshot === null) {
    return false;
  }
  return snapshot.quellen[sourceId] === false;
}
```

In `core/web/src/lib/load-entities.ts`, import `isQuelleOff` and `loadQuellenAktivSnapshot`. Inside `loadEntitiesUncached`, after `lastSeen` is loaded:

```ts
  const aktivSnapshot = loadQuellenAktivSnapshot(instanceDir);
```

After `source` is validated as a string, skip the record when off:

```ts
    if (isQuelleOff(aktivSnapshot, source)) {
      continue;
    }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/load-entities.test.ts test/export.test.ts test/validate.test.ts`

Expected: PASS. Mini-instance tests without a snapshot still see 6 entities.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/quellen/aktiv.ts core/web/src/lib/load-entities.ts core/web/test/load-entities.test.ts core/web/test/export.test.ts
git commit -m "$(cat <<'EOF'
feat(web): hide off sources from catalogue and exports

EOF
)"
```

---

### Task 8: Quellenverzeichnis follows the snapshot

**Files:**
- Modify: `core/web/src/lib/quellen/register.ts`
- Modify: `core/web/test/quellen-register.test.ts`

**Interfaces:**
- Consumes: `loadQuellenAktivSnapshot`, YAML `aktiv`
- Produces: a source is listed when the snapshot is missing and YAML `aktiv` is true; when the snapshot exists, `quellen[id] === false` hides it, a missing key falls back to YAML `aktiv`

- [ ] **Step 1: Write the failing tests**

Append to `core/web/test/quellen-register.test.ts`:

```ts
  it("hides a YAML-active source that the snapshot marks false", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "on.yml",
      `id: on
name: On
organisation:
  name: On Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "tmp", quellen: { on: false } }),
      "utf8",
    );
    expect(loadQuellenverzeichnis(dir)).toEqual([]);
  });

  it("keeps YAML aktiv when the snapshot has no key for that source", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "on.yml",
      `id: on
name: On
organisation:
  name: On Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "tmp", quellen: { other: true } }),
      "utf8",
    );
    expect(loadQuellenverzeichnis(dir)).toHaveLength(1);
  });
```

Add `writeFileSync` to the `node:fs` import if it is not already there.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core/web && npm test -- test/quellen-register.test.ts`

Expected: FAIL (`hides a YAML-active source` still returns a card).

- [ ] **Step 3: Use the snapshot in `loadQuellenverzeichnis`**

In `core/web/src/lib/quellen/register.ts`, import `loadQuellenAktivSnapshot`. In `loadQuellenverzeichnis`, after the file list is built:

```ts
  const snapshot = loadQuellenAktivSnapshot(instanceDir);
```

Replace `if (parsed.aktiv)` with:

```ts
    const snap = snapshot?.quellen[parsed.source.id];
    const listed = snap === undefined ? parsed.aktiv : snap !== false;
    if (listed) {
      active.push(parsed.source);
    }
```

`loadQuellenverzeichnis` currently takes `instanceDir`; pass that same string into `loadQuellenAktivSnapshot`.

- [ ] **Step 4: Run tests**

Run: `cd core/web && npm test -- test/quellen-register.test.ts`

Expected: PASS, including existing YAML-`aktiv: false` cases (no snapshot).

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/quellen/register.ts core/web/test/quellen-register.test.ts
git commit -m "$(cat <<'EOF'
feat(web): honour quellen aktiv snapshot on Quellenverzeichnis

EOF
)"
```

---

### Task 9: Rebuild-only release and operator docs

**Files:**
- Create: `docs/deploy/rebuild-site.sh`
- Create: `core/web/test/rebuild-site.test.ts`
- Modify: `core/pocketbase/README.md`
- Modify: `docs/ARCHITEKTUR.md`
- Modify: `README.md`
- Modify: `core/web/test/abo-deploy.test.ts` only if an existing README assertion would fail; prefer new tests in `rebuild-site.test.ts`

**Interfaces:**
- Consumes: `chreisplus quellen-aktiv`, `stage-release.sh` rsync/`ln -sfn` pattern
- Produces: rebuild-only script with `flock` + one follow-up run; no `chreisplus run` and no `--force`

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/rebuild-site.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const script = readFileSync(join(repoRoot, "docs/deploy/rebuild-site.sh"), "utf8");
const pocketbaseReadme = readFileSync(
  join(repoRoot, "core/pocketbase/README.md"),
  "utf8",
);
const arch = readFileSync(join(repoRoot, "docs/ARCHITEKTUR.md"), "utf8");
const rootReadme = readFileSync(join(repoRoot, "README.md"), "utf8");

const HINWEIS =
  "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

describe("rebuild-site.sh", () => {
  it("rebuilds without crawling", () => {
    expect(script).toContain("quellen-aktiv");
    expect(script).toContain("flock");
    expect(script).toContain("ln -sfn");
    expect(script).not.toMatch(/chreisplus run/);
    expect(script).not.toContain("--force");
    expect(script).toContain("rebuild-site.again");
  });
});

describe("operator docs", () => {
  it("documents the quellen toggle, hinweis, and rebuild path", () => {
    expect(pocketbaseReadme).toContain("quellen");
    expect(pocketbaseReadme).toContain(HINWEIS);
    expect(pocketbaseReadme).toContain("QUELLEN_REBUILD_URL");
    expect(pocketbaseReadme).toContain("rebuild-site.sh");
    expect(arch).toMatch(/quellen/);
    expect(rootReadme).toContain("rebuild-site.sh");
    expect(rootReadme).toContain("quellen-aktiv");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: FAIL with `ENOENT` on `rebuild-site.sh`.

- [ ] **Step 3: Add the script and docs**

Create `docs/deploy/rebuild-site.sh` (executable `chmod +x`):

```bash
#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

SOURCE=/srv/chreisplus-source
CURRENT=/var/www/chreisplus/current
LOCK=/var/www/chreisplus/rebuild-site.lock
FLAG=/var/www/chreisplus/rebuild-site.again

mkdir -p /var/www/chreisplus
exec 9>"$LOCK"
if ! flock -n 9; then
  echo 1 > "$FLAG"
  exit 0
fi

rebuild_once() {
  local STAMP STAGED
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  STAGED=/var/www/chreisplus/releases/$STAMP
  mkdir -p "$STAGED/instance"

  if [ -L "$CURRENT" ] && [ -d "$CURRENT/instance" ]; then
    rsync -a --delete "$CURRENT/instance/" "$STAGED/instance/"
  else
    echo "rebuild-site.sh requires an active current/ instance" >&2
    exit 1
  fi

  rm -f "$STAGED/instance/state/build-meta.json"
  rsync -a "$SOURCE/core/" "$STAGED/core/"

  uv run --project "$STAGED/core" chreisplus quellen-aktiv --instance "$STAGED/instance"

  cd "$STAGED/core/web"
  npm ci
  BUILD_STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
  CHREISPLUS_INSTANCE="$STAGED/instance" \
  CHREISPLUS_SCHEMAS="$STAGED/core/web/dist/schemas" \
  CHREISPLUS_BASE=/ \
  CHREISPLUS_SITE=https://example.org \
    npm run build
  BUILD_META_PATH="$STAGED/instance/state/build-meta.json"
  BUILD_STARTED_AT="$BUILD_STARTED_AT" BUILD_META_PATH="$BUILD_META_PATH" \
    node src/scripts/validate-build-meta.mjs
  npm prune --omit=dev
  test -x node_modules/.bin/tsx
  test -s dist/client/karte/basemap.pmtiles

  ln -sfn "$STAGED" "$CURRENT"
  systemctl reload-or-restart chreisplus-node.service
}

while true; do
  rm -f "$FLAG"
  rebuild_once
  if [[ -f "$FLAG" ]]; then
    continue
  fi
  break
done
```

If `quellen-aktiv` fails, `set -e` aborts before `ln -sfn` (stamp directory may remain unused; that is acceptable).

In `core/pocketbase/README.md`, after the `abos` section, add:

```
## Quellen on/off (`quellen`)

Admin-only collection of harvested sources. The Python pipeline upserts a row
per YAML file (`instance` + `source_id`) and never overwrites `aktiv`. Toggle
`aktiv` in Admin to pause crawls and hide that source from the next site
rebuild. Off rows stay in the list so they can be turned on again.

The first field, `hinweis`, is always:

Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.

Set `QUELLEN_REBUILD_URL` (and optional `QUELLEN_REBUILD_TOKEN`) on the
PocketBase process so an `aktiv` change POSTs a localhost rebuild. The
receiver must start [`docs/deploy/rebuild-site.sh`](../../docs/deploy/rebuild-site.sh)
(no `chreisplus run`, no `--force`). Bind that endpoint to localhost.

If `QUELLEN_REBUILD_URL` is unset, the toggle still saves; crawls stop on the
next pipeline run; the public site waits for a manual publish.

Operator smoke (disposable data only): turn `aktiv` off → wait for rebuild →
public detail URL gone from HTML, search, and exports → turn on → URL back.
JSON files under `data/` stay on disk.
```

In `docs/ARCHITEKTUR.md`, replace the PocketBase sentence with:

```
PocketBase (`/pb/`) is the writable admin/API path for Meldungen, Abos, and the
Quellen on/off switch (`quellen`); entity data and the public site stay file-based.
`state/quellen_aktiv.json` is the publish snapshot of that switch.
```

In root `README.md`, next to the `stage-release.sh` deploy paragraph, add that a Quellen `aktiv` toggle runs [`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh) (atomic symlink, **no** pipeline `--force`; `chreisplus quellen-aktiv` then `astro build`). Mention `PB_API_TOKEN` / `PB_URL` for the pipeline and rebuild, and `QUELLEN_REBUILD_URL` on PocketBase.

- [ ] **Step 4: Run the tests**

Run: `cd core/web && npm test -- test/rebuild-site.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/deploy/rebuild-site.sh core/web/test/rebuild-site.test.ts core/pocketbase/README.md docs/ARCHITEKTUR.md README.md
git commit -m "$(cat <<'EOF'
docs: add rebuild-only release for quellen aktiv toggle

EOF
)"
```

---

## Self-review (spec coverage)

| Spec | Task |
|------|------|
| §5 collection, null rules, unique index, `aktiv` without required | 1 |
| §5.1 frozen `hinweis` | 2 |
| §5.2 rebuild POST only when `aktiv` changes; no POST if env empty; no rebuild on create / name patch | 2 |
| §6 YAML seed; never PATCH `aktiv`; omit `hinweis` on create | 4 |
| Snapshot JSON shape | 3 |
| No token → YAML map | 3–4 |
| Token + PB down → no snapshot write | 4 |
| CLI `quellen-aktiv` | 5 |
| Runner skip `inactive`; `--force` does not override; `--dry-run` no snapshot | 6 |
| PB down → skip all, exit 1 | 6 |
| `loadEntities` / exports drop offs; missing snapshot fail-open | 7 |
| Malformed snapshot throws | 7 |
| Quellenverzeichnis snapshot vs YAML fallback | 8 |
| Rebuild-only script, flock, no `--force`, docs, operator smoke | 9 |
| No YAML rewrite, no JSON delete | constraints / omitted tasks |
