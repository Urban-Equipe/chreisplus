import json
from datetime import UTC, datetime
from pathlib import Path
from urllib.error import URLError
from urllib.parse import parse_qs, urlparse
from urllib.request import Request

from chreisplus.hervorhebungen import sync_hervorhebungen

NOW = datetime(2026, 9, 25, 8, 0, tzinfo=UTC)
YML = """\
plaetze: 7
zyklus_stunden: 24
intervall_min_minuten: 15
tipp_laufzeit_tage: 3
aktivitaet_vorlauf_tage: 14
auswahl: reihum
"""


def write_config(instance: Path) -> None:
    instance.mkdir(parents=True, exist_ok=True)
    (instance / "hervorhebung.yml").write_text(YML, encoding="utf-8")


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
    def __init__(self, rows: list[dict]):
        self.rows = [dict(row) for row in rows]
        self.calls: list[Request] = []

    def __call__(self, req: Request, timeout=None):
        self.calls.append(req)
        method = req.get_method()
        if method == "GET":
            query = parse_qs(urlparse(req.full_url).query)
            page = int(query.get("page", ["1"])[0])
            per_page = int(query.get("perPage", ["200"])[0])
            start = (page - 1) * per_page
            items = self.rows[start : start + per_page]
            pages = max(1, (len(self.rows) + per_page - 1) // per_page)
            return FakeResponse(
                {
                    "items": items,
                    "page": page,
                    "perPage": per_page,
                    "totalItems": len(self.rows),
                    "totalPages": pages,
                }
            )
        if method == "PATCH":
            body = json.loads(req.data.decode())
            row_id = req.full_url.rstrip("/").split("/")[-1]
            for index, row in enumerate(self.rows):
                if row["id"] == row_id:
                    self.rows[index] = {**row, **body}
                    return FakeResponse(self.rows[index])
            raise AssertionError(row_id)
        raise AssertionError(method)


def snapshot_of(instance: Path) -> dict:
    return json.loads(
        (instance / "state" / "hervorhebungen.json").read_text(encoding="utf-8")
    )


def tip(row_id: str, entity_id: str, **extra) -> dict:
    return {
        "id": row_id,
        "instance": "inst",
        "entity_id": entity_id,
        "entity_typ": "treffpunkt",
        "status": "tipp",
        "sichtbar_ab": "",
        "gueltig_bis": "",
        "anzahl_tipps": 2,
        "notiz": "intern",
        **extra,
    }


def test_new_tip_is_stamped_for_three_days(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB([tip("rec1", "tp_park")])
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    patches = [call for call in fake.calls if call.get_method() == "PATCH"]
    assert len(patches) == 1
    body = json.loads(patches[0].data.decode())
    assert body == {
        "sichtbar_ab": "2026-09-25T08:00:00.000Z",
        "gueltig_bis": "2026-09-28T08:00:00.000Z",
    }
    assert snapshot_of(instance) == {
        "eintraege": [
            {
                "entity_id": "tp_park",
                "entity_typ": "treffpunkt",
                "gueltig_bis": "2026-09-28T08:00:00.000Z",
                "sichtbar_ab": "2026-09-25T08:00:00.000Z",
                "status": "tipp",
            }
        ],
        "instance": "inst",
    }


def test_expired_tip_with_a_later_tip_starts_a_new_window(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "rec1",
                "tp_park",
                sichtbar_ab="2026-09-25T08:00:00.000Z",
                gueltig_bis="2026-09-28T08:00:00.000Z",
                letzter_tipp_am="2026-09-29T10:00:00.000Z",
            )
        ]
    )
    build = datetime(2026, 9, 30, 8, 0, tzinfo=UTC)
    result = sync_hervorhebungen(
        instance,
        now=build,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    patches = [call for call in fake.calls if call.get_method() == "PATCH"]
    assert len(patches) == 1
    body = json.loads(patches[0].data.decode())
    assert body == {
        "sichtbar_ab": "2026-09-30T08:00:00.000Z",
        "gueltig_bis": "2026-10-03T08:00:00.000Z",
    }
    row = snapshot_of(instance)["eintraege"][0]
    assert row["sichtbar_ab"] == "2026-09-30T08:00:00.000Z"
    assert row["gueltig_bis"] == "2026-10-03T08:00:00.000Z"
    assert row["status"] == "tipp"

    later = sync_hervorhebungen(
        instance,
        now=datetime(2026, 10, 1, 8, 0, tzinfo=UTC),
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert later.ok is True
    assert len([call for call in fake.calls if call.get_method() == "PATCH"]) == 1
    kept = snapshot_of(instance)["eintraege"][0]
    assert kept["sichtbar_ab"] == "2026-09-30T08:00:00.000Z"
    assert kept["gueltig_bis"] == "2026-10-03T08:00:00.000Z"


def test_click_during_the_open_window_does_not_extend_it(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "rec1",
                "tp_park",
                sichtbar_ab="2026-09-25T08:00:00.000Z",
                gueltig_bis="2026-09-28T08:00:00.000Z",
                letzter_tipp_am="2026-09-26T12:00:00.000Z",
            )
        ]
    )
    result = sync_hervorhebungen(
        instance,
        now=datetime(2026, 9, 26, 18, 0, tzinfo=UTC),
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    row = snapshot_of(instance)["eintraege"][0]
    assert row["sichtbar_ab"] == "2026-09-25T08:00:00.000Z"
    assert row["gueltig_bis"] == "2026-09-28T08:00:00.000Z"


def test_expired_tip_without_a_later_tip_keeps_the_old_window(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "rec1",
                "tp_park",
                sichtbar_ab="2026-09-25T08:00:00.000Z",
                gueltig_bis="2026-09-28T08:00:00.000Z",
                letzter_tipp_am="2026-09-25T07:00:00.000Z",
            )
        ]
    )
    result = sync_hervorhebungen(
        instance,
        now=datetime(2026, 9, 30, 8, 0, tzinfo=UTC),
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    row = snapshot_of(instance)["eintraege"][0]
    assert row["sichtbar_ab"] == "2026-09-25T08:00:00.000Z"
    assert row["gueltig_bis"] == "2026-09-28T08:00:00.000Z"


def test_click_inside_the_window_does_not_restart_it_after_expiry(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "rec1",
                "tp_park",
                sichtbar_ab="2026-09-25T08:00:00.000Z",
                gueltig_bis="2026-09-28T08:00:00.000Z",
                letzter_tipp_am="2026-09-26T12:00:00.000Z",
            )
        ]
    )
    result = sync_hervorhebungen(
        instance,
        now=datetime(2026, 9, 30, 8, 0, tzinfo=UTC),
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    row = snapshot_of(instance)["eintraege"][0]
    assert row["gueltig_bis"] == "2026-09-28T08:00:00.000Z"


def test_expired_pinned_and_blocked_rows_ignore_a_later_tip(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "pin",
                "tp_pin",
                status="fixiert",
                sichtbar_ab="2026-09-01T00:00:00.000Z",
                gueltig_bis="2026-09-04T00:00:00.000Z",
                letzter_tipp_am="2026-09-20T00:00:00.000Z",
            ),
            tip(
                "block",
                "tp_block",
                status="gesperrt",
                sichtbar_ab="2026-09-01T00:00:00.000Z",
                gueltig_bis="2026-09-04T00:00:00.000Z",
                letzter_tipp_am="2026-09-20T00:00:00.000Z",
            ),
        ]
    )
    result = sync_hervorhebungen(
        instance,
        now=datetime(2026, 9, 30, 8, 0, tzinfo=UTC),
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    assert snapshot_of(instance)["eintraege"] == [
        {
            "entity_id": "tp_block",
            "entity_typ": "treffpunkt",
            "gueltig_bis": "2026-09-04T00:00:00.000Z",
            "sichtbar_ab": "2026-09-01T00:00:00.000Z",
            "status": "gesperrt",
        },
        {
            "entity_id": "tp_pin",
            "entity_typ": "treffpunkt",
            "gueltig_bis": "2026-09-04T00:00:00.000Z",
            "sichtbar_ab": "2026-09-01T00:00:00.000Z",
            "status": "fixiert",
        },
    ]


def test_second_build_does_not_move_the_window(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip(
                "rec1",
                "tp_park",
                sichtbar_ab="2026-09-25T08:00:00.000Z",
                gueltig_bis="2026-09-28T08:00:00.000Z",
            )
        ]
    )
    later = datetime(2026, 9, 26, 8, 0, tzinfo=UTC)
    result = sync_hervorhebungen(
        instance,
        now=later,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    row = snapshot_of(instance)["eintraege"][0]
    assert row["sichtbar_ab"] == "2026-09-25T08:00:00.000Z"
    assert row["gueltig_bis"] == "2026-09-28T08:00:00.000Z"


def test_pinned_and_blocked_rows_are_copied_unchanged(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB(
        [
            tip("pin", "tp_pin", status="fixiert", sichtbar_ab="", gueltig_bis=""),
            tip(
                "block",
                "tp_block",
                status="gesperrt",
                sichtbar_ab="2026-09-01T00:00:00.000Z",
                gueltig_bis="2026-09-04T00:00:00.000Z",
            ),
        ]
    )
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    payload = snapshot_of(instance)
    assert "notiz" not in json.dumps(payload)
    assert "anzahl_tipps" not in json.dumps(payload)
    assert payload["eintraege"] == [
        {
            "entity_id": "tp_block",
            "entity_typ": "treffpunkt",
            "gueltig_bis": "2026-09-04T00:00:00.000Z",
            "sichtbar_ab": "2026-09-01T00:00:00.000Z",
            "status": "gesperrt",
        },
        {
            "entity_id": "tp_pin",
            "entity_typ": "treffpunkt",
            "gueltig_bis": None,
            "sichtbar_ab": None,
            "status": "fixiert",
        },
    ]


def test_unreachable_pocketbase_keeps_the_snapshot(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    path = instance / "state" / "hervorhebungen.json"
    path.parent.mkdir(parents=True)
    path.write_text('{"instance":"inst","eintraege":[]}\n', encoding="utf-8")
    before = path.read_bytes()

    def boom(req, timeout=None):
        raise URLError("down")

    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=boom,
    )
    assert result.ok is False
    assert path.read_bytes() == before


def test_missing_token_does_not_touch_the_snapshot(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    path = instance / "state" / "hervorhebungen.json"
    path.parent.mkdir(parents=True)
    path.write_text('{"instance":"inst","eintraege":[]}\n', encoding="utf-8")
    before = path.read_bytes()

    def boom(req, timeout=None):
        raise AssertionError("no request without a token")

    result = sync_hervorhebungen(instance, now=NOW, environ={}, urlopen=boom)
    assert result.ok is True
    assert path.read_bytes() == before


def test_dry_run_does_not_stamp_or_write(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    fake = FakePB([tip("rec1", "tp_park")])
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        dry_run=True,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=fake,
    )
    assert result.ok is True
    assert [call.get_method() for call in fake.calls] == ["GET"]
    assert not (instance / "state" / "hervorhebungen.json").exists()


def test_empty_list_accepts_pocketbase_zero_page_count(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)

    def urlopen(req: Request, timeout=None):
        return FakeResponse(
            {
                "items": [],
                "page": 1,
                "perPage": 200,
                "totalItems": 0,
                "totalPages": 0,
            }
        )

    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=urlopen,
    )
    assert result.ok is True
    assert snapshot_of(instance)["eintraege"] == []


def test_non_integer_page_count_is_rejected(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)

    def urlopen(req: Request, timeout=None):
        return FakeResponse(
            {
                "items": [],
                "page": 1,
                "perPage": 200,
                "totalItems": 0,
                "totalPages": "0",
            }
        )

    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=urlopen,
    )
    assert result.ok is False
    assert result.error == "hervorhebungen list has no page count"


def test_empty_collection_writes_an_empty_snapshot(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=FakePB([]),
    )
    assert result.ok is True
    assert snapshot_of(instance)["eintraege"] == []


def test_pages_are_followed(tmp_path: Path):
    instance = tmp_path / "inst"
    write_config(instance)
    rows = [
        tip(
            f"r{i}",
            f"tp_{i:03d}",
            sichtbar_ab="2026-09-01T00:00:00.000Z",
            gueltig_bis="2026-09-04T00:00:00.000Z",
        )
        for i in range(201)
    ]
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=FakePB(rows),
    )
    assert result.ok is True
    assert len(snapshot_of(instance)["eintraege"]) == 201


def test_missing_config_does_not_write(tmp_path: Path):
    instance = tmp_path / "inst"
    instance.mkdir()
    result = sync_hervorhebungen(
        instance,
        now=NOW,
        environ={"PB_API_TOKEN": "tok"},
        urlopen=FakePB([tip("rec1", "tp_park")]),
    )
    assert result.ok is False
    assert not (instance / "state" / "hervorhebungen.json").exists()
