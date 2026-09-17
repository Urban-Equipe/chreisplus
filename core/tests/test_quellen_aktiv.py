import json
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request

from chreisplus.quellen_aktiv import (
    DEFAULT_COLLECTION,
    DEFAULT_PB_URL,
    SyncResult,
    escape_filter_value,
    read_quellen_aktiv_env,
    read_snapshot,
    sync_quellen_aktiv,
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
            body = json.loads(req.data.decode())
            assert "aktiv" not in body
            assert "hinweis" not in body
            self.rows[0] = {**self.rows[0], **body}
            return FakeResponse(self.rows[0])
        raise AssertionError(f"unexpected {method} {url}")


def test_sync_without_token_uses_yaml_and_writes_snapshot(tmp_path: Path):
    instance = _write_quellen(
        tmp_path / "inst", {"orte.yml": ORTE_YML, "crawl.yml": CRAWL_YML}
    )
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
    posted = json.loads(
        next(c.data for c in fake.calls if c.get_method() == "POST").decode()
    )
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
    patched = json.loads(
        next(c.data for c in fake.calls if c.get_method() == "PATCH").decode()
    )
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


def test_sync_http_400_includes_body(tmp_path: Path):
    instance = _write_quellen(tmp_path / "inst", {"orte.yml": ORTE_YML})

    def boom(req: Request, timeout=None):
        raise HTTPError(
            req.full_url,
            400,
            "Bad Request",
            hdrs=None,
            fp=BytesIO(b'{"data":{},"message":"Failed to create record."}'),
        )

    result = sync_quellen_aktiv(
        instance,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=boom,
    )
    assert result.ok is False
    assert "Failed to create record" in (result.error or "")
