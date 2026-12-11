from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
from time import sleep
from typing import Self
from urllib.error import HTTPError

import pytest

from chreisplus.adapters.files import FETCH_TIMEOUT_S, read_payload
from chreisplus.adapters.http import HttpConfig
from chreisplus.adapters.registry import fetch
from chreisplus.register.models import Source

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"

_ICS = b"BEGIN:VCALENDAR\nEND:VCALENDAR\n"

_NO_RATE = HttpConfig(rate_limit_seconds=0)


def _source(url: str) -> Source:
    return Source(
        id="s",
        name="s",
        organisation={"name": "s", "website": "https://example.org"},
        adapter="ics",
        url=url,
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


@contextmanager
def _serve(handler: type[BaseHTTPRequestHandler]):
    server = HTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        thread.join(timeout=2)


class _OkHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/robots.txt":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/calendar")
        self.send_header("Content-Length", str(len(_ICS)))
        self.end_headers()
        self.wfile.write(_ICS)

    def log_message(self, format: str, *args: object) -> None:
        return


class _NotFoundHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        self.send_error(404)

    def log_message(self, format: str, *args: object) -> None:
        return


class _SlowHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/robots.txt":
            self.send_error(404)
            return
        sleep(2)
        self.send_response(200)
        self.end_headers()
        self.wfile.write(_ICS)

    def log_message(self, format: str, *args: object) -> None:
        return


def test_file_url_reads_bytes_from_fixtures_dir(tmp_path: Path):
    (tmp_path / "kalender.ics").write_bytes(_ICS)
    assert read_payload(_source("file:kalender.ics"), tmp_path) == _ICS


def test_http_url_returns_response_body():
    with _serve(_OkHandler) as origin:
        body = read_payload(
            _source(f"{origin}/kalender.ics"), Path("/unused"), _NO_RATE
        )
        assert body == _ICS


def test_https_url_is_fetched(monkeypatch: pytest.MonkeyPatch):
    seen: dict[str, object] = {}

    class _Resp:
        def __init__(self) -> None:
            self._body = BytesIO(_ICS)

        def read(self, amt: int = -1) -> bytes:
            return self._body.read(amt)

        def __enter__(self) -> Self:
            return self

        def __exit__(self, *args: object) -> None:
            return None

    def fake_urlopen(request: object, timeout: object) -> _Resp:
        url = request.full_url  # type: ignore[attr-defined]
        if url.endswith("/robots.txt"):
            raise HTTPError(url, 404, "Not Found", hdrs=None, fp=BytesIO())
        seen["url"] = url
        seen["timeout"] = timeout
        seen["ua"] = request.get_header("User-agent")  # type: ignore[attr-defined]
        return _Resp()

    monkeypatch.setattr("chreisplus.adapters.http.urlopen", fake_urlopen)
    body = read_payload(_source("https://example.org/feed.ics"), Path("."))
    assert body == _ICS
    assert seen["url"] == "https://example.org/feed.ics"
    assert seen["timeout"] == FETCH_TIMEOUT_S
    assert seen["ua"] == "chreisplus/0.1"


def test_http_error_status_raises():
    with _serve(_NotFoundHandler) as origin:
        with pytest.raises(HTTPError) as exc:
            read_payload(_source(f"{origin}/missing.ics"), Path("/unused"), _NO_RATE)
        assert exc.value.code == 404


def test_http_fetch_times_out():
    with _serve(_SlowHandler) as origin, pytest.raises(TimeoutError):
        read_payload(
            _source(f"{origin}/slow.ics"),
            Path("/unused"),
            HttpConfig(timeout_s=0.2, rate_limit_seconds=0),
        )


def test_unsupported_url_scheme_raises():
    with pytest.raises(ValueError, match="unsupported url scheme"):
        read_payload(_source("ftp://example.org/feed.ics"), Path("."))


def test_ics_adapter_parses_calendar_fetched_over_http():
    payload = (FIXTURES / "kalender.ics").read_bytes()

    class _IcsHandler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, format: str, *args: object) -> None:
            return

    with _serve(_IcsHandler) as origin:
        rows = fetch(_source(f"{origin}/kalender.ics"), Path("/unused"), _NO_RATE)
        assert rows[0]["uid"] == "ping-pong-1"
        assert rows[0]["summary"] == "Offenes Ping-Pong"
