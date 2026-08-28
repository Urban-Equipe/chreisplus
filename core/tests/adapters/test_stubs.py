from pathlib import Path

import pytest

from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source


def _src(adapter: str) -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter=adapter,
        url="file:x",
        frequenz="taeglich",
        entitaet="aktivitaet",
        external_id_path="uid",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte="keine",
        aktiv=True,
    )


def test_crawl_stub():
    with pytest.raises(NotImplementedError):
        fetch(_src("crawl"), Path("/tmp"))


def test_manuell_stub():
    with pytest.raises(NotImplementedError):
        fetch(_src("manuell"), Path("/tmp"))
