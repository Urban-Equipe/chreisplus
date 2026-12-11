from pathlib import Path

from chreisplus.store.serialize import dumps, write_json


def test_dumps_sorts_keys_two_spaces_utf8_trailing_newline():
    text = dumps({"b": "ä", "a": 1})
    assert text == '{\n  "a": 1,\n  "b": "ä"\n}\n'
    assert "\\u00e4" not in text


def test_dumps_is_byte_stable():
    obj = {"z": [2, 1], "m": {"k": True}}
    assert dumps(obj) == dumps(obj)


def test_write_json_roundtrip(tmp_path: Path):
    path = tmp_path / "x.json"
    write_json(path, {"id": "tp_a"})
    assert path.read_text(encoding="utf-8") == dumps({"id": "tp_a"})
    assert list(tmp_path.iterdir()) == [path]
