from pathlib import Path

from chreisplus.register.loader import load_register, load_quelle_file

MIN = """
id: gz-test
name: GZ Test
organisation:
  name: GZ Test
  website: https://example.org
adapter: ics
url: file:kalender.ics
frequenz: taeglich
entitaet: aktivitaet
external_id: uid
mapping:
  titel: summary
lizenz: cc0
bildrechte: keine
aktiv: true
"""


def test_load_quelle_file(tmp_path: Path):
    p = tmp_path / "gz-test.yml"
    p.write_text(MIN, encoding="utf-8")
    src = load_quelle_file(p)
    assert src.id == "gz-test"
    assert src.adapter == "ics"
    assert src.external_id_path == "uid"


def test_load_register_reads_yml_only(tmp_path: Path):
    q = tmp_path / "quellen"
    q.mkdir()
    (q / "a.yml").write_text(MIN, encoding="utf-8")
    (q / "note.txt").write_text("ignore", encoding="utf-8")
    sources = load_register(tmp_path)
    assert [s.id for s in sources] == ["gz-test"]
