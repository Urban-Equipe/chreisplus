import json
from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

NESTED = {
    "data": {
        "participatoryProcesses": [
            {
                "components": [
                    None,
                    {
                        "meetings": {
                            "pageInfo": {"hasNextPage": False},
                            "nodes": [
                                {
                                    "id": "1",
                                    "title": {"translation": "Mitwirkungsstand"},
                                },
                                {
                                    "id": "2",
                                    "title": {"translation": "Projektschmiede III."},
                                },
                            ],
                        }
                    },
                    {"name": "Pages"},
                ]
            }
        ]
    },
    "errors": [
        {
            "message": "Cannot return null for non-nullable field Coordinates.latitude",
        }
    ],
}


def _source(
    url: str, records_path: str = "participatoryProcesses.components.meetings.nodes"
) -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="graphql",
        url=url,
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
        query="{ participatoryProcesses { id } }",
        records_path=records_path,
    )


def test_flattens_nested_nodes_and_ignores_graphql_errors(tmp_path: Path):
    (tmp_path / "payload.json").write_text(json.dumps(NESTED), encoding="utf-8")
    rows = fetch(_source("file:payload.json"), tmp_path)
    assert [row["id"] for row in rows] == ["1", "2"]
    assert rows[0]["title"]["translation"] == "Mitwirkungsstand"


def test_missing_data_raises(tmp_path: Path):
    (tmp_path / "payload.json").write_text(
        json.dumps({"errors": [{"message": "boom"}]}), encoding="utf-8"
    )
    with pytest.raises(TypeError, match="GraphQL response data must be an object"):
        fetch(_source("file:payload.json"), tmp_path)


def test_null_data_raises(tmp_path: Path):
    (tmp_path / "payload.json").write_text(json.dumps({"data": None}), encoding="utf-8")
    with pytest.raises(TypeError, match="GraphQL response data must be an object"):
        fetch(_source("file:payload.json"), tmp_path)


def test_has_next_page_raises(tmp_path: Path):
    payload = json.loads(json.dumps(NESTED))
    payload["data"]["participatoryProcesses"][0]["components"][1]["meetings"][
        "pageInfo"
    ]["hasNextPage"] = True
    (tmp_path / "payload.json").write_text(json.dumps(payload), encoding="utf-8")
    with pytest.raises(ValueError, match="hasNextPage"):
        fetch(_source("file:payload.json"), tmp_path)


def test_empty_flatten_returns_empty_list(tmp_path: Path):
    (tmp_path / "payload.json").write_text(
        json.dumps({"data": {"participatoryProcesses": []}}), encoding="utf-8"
    )
    assert fetch(_source("file:payload.json"), tmp_path) == []
