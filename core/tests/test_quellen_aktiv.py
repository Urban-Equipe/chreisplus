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
