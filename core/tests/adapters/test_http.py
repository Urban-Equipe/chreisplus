from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from typing import ClassVar
from urllib.error import HTTPError

import pytest

from chreisplus.adapters.http import HttpConfig, get, load_http_config


@contextmanager
def _serve(handler):
    server = HTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        thread.join(timeout=2)


class _BodyHandler(BaseHTTPRequestHandler):
    body = b"ok"
    status = 200
    hits: ClassVar[list[str]] = []

    def do_GET(self) -> None:
        type(self).hits.append(self.path)
        self.send_response(self.status)
        self.send_header("Content-Length", str(len(self.body)))
        self.end_headers()
        self.wfile.write(self.body)

    def log_message(self, format: str, *args: object) -> None:
        return


def test_load_http_config_defaults(tmp_path: Path):
    cfg = load_http_config(tmp_path)
    assert cfg.user_agent == "chreisplus/0.1"
    assert cfg.timeout_s == 30
    assert cfg.rate_limit_seconds == 1
    assert cfg.max_retries == 3


def test_load_http_config_reads_yml_and_rejects_unknown(tmp_path: Path):
    (tmp_path / "http.yml").write_text(
        "user_agent: bot/9\ntimeout_s: 5\n", encoding="utf-8"
    )
    cfg = load_http_config(tmp_path)
    assert cfg.user_agent == "bot/9"
    assert cfg.timeout_s == 5
    (tmp_path / "http.yml").write_text("nope: 1\n", encoding="utf-8")
    with pytest.raises(ValueError, match="unknown"):
        load_http_config(tmp_path)


def test_user_agent_header():
    seen: dict[str, str] = {}

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            seen["ua"] = self.headers.get("User-Agent", "")
            super().do_GET()

    with _serve(H) as origin:
        get(f"{origin}/x", HttpConfig(user_agent="bot/9", rate_limit_seconds=0))
    assert seen["ua"] == "bot/9"


def test_robots_disallow_raises():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                body = b"User-agent: *\nDisallow: /secret\n"
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            super().do_GET()

    with _serve(H) as origin, pytest.raises(PermissionError, match="robots"):
        get(f"{origin}/secret", HttpConfig(rate_limit_seconds=0))


def test_robots_equal_length_allow_wins_over_disallow():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                body = b"User-agent: *\nDisallow: /foo\nAllow: /foo\n"
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path == "/foo":
                self.body = b"ok"
            super().do_GET()

    with _serve(H) as origin:
        assert get(f"{origin}/foo", HttpConfig(rate_limit_seconds=0)) == b"ok"


def test_robots_allow_longer_path_overrides_disallow_prefix():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                body = (
                    b"User-agent: *\n"
                    b"Disallow: /wp/wp-admin/\n"
                    b"Allow: /wp/wp-admin/admin-ajax.php\n"
                )
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if self.path == "/wp/wp-admin/admin-ajax.php":
                self.body = b"ajax"
            super().do_GET()

    with _serve(H) as origin:
        cfg = HttpConfig(rate_limit_seconds=0)
        assert get(f"{origin}/wp/wp-admin/admin-ajax.php", cfg) == b"ajax"
        with pytest.raises(PermissionError, match="robots"):
            get(f"{origin}/wp/wp-admin/", cfg)
        with pytest.raises(PermissionError, match="robots"):
            get(f"{origin}/wp/wp-admin/foo", cfg)


def test_robots_403_allows_get():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(403)
                return
            super().do_GET()

    with _serve(H) as origin:
        assert get(f"{origin}/photo.jpg", HttpConfig(rate_limit_seconds=0)) == b"ok"


def test_robots_404_allows_get():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            super().do_GET()

    with _serve(H) as origin:
        assert get(f"{origin}/ok", HttpConfig(rate_limit_seconds=0)) == b"ok"


def test_rate_limit_sleeps_between_same_host():
    slept: list[float] = []
    clock = {"t": 100.0}

    def mono() -> float:
        return clock["t"]

    def nap(seconds: float) -> None:
        slept.append(seconds)
        clock["t"] += seconds

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            super().do_GET()

    cfg = HttpConfig(rate_limit_seconds=0.5, sleep=nap, monotonic=mono)
    with _serve(H) as origin:
        get(f"{origin}/a", cfg)
        get(f"{origin}/b", cfg)
    assert 0.5 in slept


def test_retry_429_then_ok():
    n = {"i": 0}

    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            n["i"] += 1
            if n["i"] == 1:
                self.send_response(429)
                self.send_header("Retry-After", "0")
                self.end_headers()
                return
            super().do_GET()

    with _serve(H) as origin:
        assert (
            get(f"{origin}/x", HttpConfig(rate_limit_seconds=0, sleep=lambda s: None))
            == b"ok"
        )
    assert n["i"] == 2


def test_get_encodes_spaces_in_path():
    class H(_BodyHandler):
        body = b"jpeg"
        hits: ClassVar[list[str]] = []

        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            super().do_GET()

    H.hits = []
    with _serve(H) as origin:
        body = get(
            f"{origin}/Junge Talente.jpg",
            HttpConfig(rate_limit_seconds=0),
        )
    assert body == b"jpeg"
    assert any(path.endswith("/Junge%20Talente.jpg") for path in H.hits)


def test_404_not_retried():
    class H(_BodyHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            self.send_error(404)

    with _serve(H) as origin:
        with pytest.raises(HTTPError) as exc:
            get(f"{origin}/missing", HttpConfig(rate_limit_seconds=0))
        assert exc.value.code == 404


def test_response_data_counts_as_progress_on_the_bound_watch():
    from chreisplus.adapters.http import FetchWatch, bind_watch

    ticks = iter(range(100))
    watch = FetchWatch(monotonic=lambda: float(next(ticks)))
    assert watch.last_progress == 0.0

    class H(_BodyHandler):
        body = b"x" * (200 * 1024)

    bind_watch(watch)
    try:
        with _serve(H) as origin:
            assert get(f"{origin}/big", HttpConfig(rate_limit_seconds=0)) == H.body
    finally:
        bind_watch(None)
    # robots.txt and the body each beat, the body once per 64 KiB chunk
    assert watch.last_progress > 3.0


def test_cancelled_watch_stops_the_next_request():
    from chreisplus.adapters.http import FetchCancelled, FetchWatch, bind_watch

    class H(_BodyHandler):
        hits: ClassVar[list[str]] = []

    watch = FetchWatch()
    watch.cancel()
    bind_watch(watch)
    try:
        with _serve(H) as origin, pytest.raises(FetchCancelled):
            get(f"{origin}/x", HttpConfig(rate_limit_seconds=0))
    finally:
        bind_watch(None)
    assert H.hits == []


def test_retry_wait_counts_as_progress_and_sees_cancel():
    from chreisplus.adapters.http import FetchCancelled, FetchWatch, bind_watch

    class H(_BodyHandler):
        hits: ClassVar[list[str]] = []

        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            type(self).hits.append(self.path)
            self.send_response(429)
            self.send_header("Retry-After", "120")
            self.end_headers()

    H.hits = []
    watch = FetchWatch()
    slices: list[float] = []

    def nap(seconds: float) -> None:
        slices.append(seconds)
        watch.cancel()

    bind_watch(watch)
    try:
        with _serve(H) as origin, pytest.raises(FetchCancelled):
            get(
                f"{origin}/x",
                HttpConfig(rate_limit_seconds=0, max_retries=1, sleep=nap),
            )
    finally:
        bind_watch(None)
    assert slices == [5.0]
    assert H.hits == ["/x"]


def test_https_trusts_the_certifi_bundle_on_top_of_the_system_store():
    # a host whose system store lags (macOS lacks DigiCert's G5 root) still
    # verifies sites that chain to a current Mozilla root
    import ssl

    import certifi

    from chreisplus.adapters import http as http_adapter

    context = http_adapter._tls_context()
    assert context.verify_mode == ssl.CERT_REQUIRED
    assert context.check_hostname
    bundled = ssl.create_default_context(cafile=certifi.where())
    have = {cert["serialNumber"] for cert in context.get_ca_certs()}
    assert {cert["serialNumber"] for cert in bundled.get_ca_certs()} <= have
