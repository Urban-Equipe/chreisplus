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
