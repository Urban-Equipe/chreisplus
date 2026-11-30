import socket
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

import pytest

import chreisplus.adapters.http as http_mod
from chreisplus.adapters.http import CONNECT_TIMEOUT_S, HttpConfig, get

_V6 = (socket.AF_INET6, socket.SOCK_STREAM, 6, "", ("2001:db8::1", 443, 0, 0))
_V6B = (socket.AF_INET6, socket.SOCK_STREAM, 6, "", ("2001:db8::2", 443, 0, 0))
_V4 = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("192.0.2.1", 443))


@pytest.fixture(autouse=True)
def _forget_dead_addresses() -> Iterator[None]:
    http_mod._dead_addresses.clear()
    yield
    http_mod._dead_addresses.clear()


class _FakeSocket:
    """Records connect attempts; addresses in ``failures`` raise on connect."""

    def __init__(self, log: list, failures: dict, family, socktype, proto) -> None:
        self.log = log
        self.failures = failures
        self.timeouts: list[float | None] = []
        self.closed = False

    def settimeout(self, value: float | None) -> None:
        self.timeouts.append(value)

    def bind(self, address: object) -> None:
        return None

    def connect(self, sockaddr: tuple) -> None:
        self.log.append((sockaddr[0], self.timeouts[-1]))
        exc = self.failures.get(sockaddr[0])
        if exc is not None:
            raise exc

    def close(self) -> None:
        self.closed = True


@pytest.fixture
def fake_net(monkeypatch: pytest.MonkeyPatch):
    state: dict = {"infos": [], "failures": {}, "log": [], "sockets": []}

    def fake_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
        return list(state["infos"])

    def fake_socket(family, socktype, proto):
        sock = _FakeSocket(state["log"], state["failures"], family, socktype, proto)
        state["sockets"].append(sock)
        return sock

    monkeypatch.setattr(http_mod.socket, "getaddrinfo", fake_getaddrinfo)
    monkeypatch.setattr(http_mod.socket, "socket", fake_socket)
    return state


def test_timed_out_first_address_falls_back_to_second(fake_net):
    fake_net["infos"] = [_V6, _V4]
    fake_net["failures"] = {"2001:db8::1": TimeoutError("timed out")}

    sock = http_mod._create_connection(("example.org", 443), 30.0)

    assert fake_net["log"] == [
        ("2001:db8::1", CONNECT_TIMEOUT_S),
        ("192.0.2.1", 30.0),
    ]
    assert fake_net["sockets"][0].closed
    assert sock is fake_net["sockets"][1]
    assert sock.timeouts[-1] == 30.0


def test_refused_first_address_falls_back_to_second(fake_net):
    fake_net["infos"] = [_V6, _V4]
    fake_net["failures"] = {"2001:db8::1": ConnectionRefusedError()}

    sock = http_mod._create_connection(("example.org", 443), 30.0)

    assert [addr for addr, _ in fake_net["log"]] == ["2001:db8::1", "192.0.2.1"]
    assert sock is fake_net["sockets"][1]


def test_families_are_interleaved(fake_net):
    fake_net["infos"] = [_V6, _V6B, _V4]
    fake_net["failures"] = {
        "2001:db8::1": TimeoutError(),
        "192.0.2.1": TimeoutError(),
    }

    http_mod._create_connection(("example.org", 443), 30.0)

    assert [addr for addr, _ in fake_net["log"]] == [
        "2001:db8::1",
        "192.0.2.1",
        "2001:db8::2",
    ]


def test_dead_address_is_tried_last_on_next_connection(fake_net):
    fake_net["infos"] = [_V6, _V4]
    fake_net["failures"] = {"2001:db8::1": TimeoutError()}
    http_mod._create_connection(("example.org", 443), 30.0)
    fake_net["log"].clear()

    http_mod._create_connection(("example.org", 443), 30.0)

    assert [addr for addr, _ in fake_net["log"]] == ["192.0.2.1"]


def test_single_address_keeps_full_timeout(fake_net):
    fake_net["infos"] = [_V4]

    http_mod._create_connection(("example.org", 443), 30.0)

    assert fake_net["log"] == [("192.0.2.1", 30.0)]


def test_connect_budget_never_exceeds_read_timeout(fake_net):
    fake_net["infos"] = [_V6, _V4]
    fake_net["failures"] = {"2001:db8::1": TimeoutError()}

    http_mod._create_connection(("example.org", 443), 0.5)

    assert fake_net["log"] == [("2001:db8::1", 0.5), ("192.0.2.1", 0.5)]


def test_all_addresses_failing_raises_first_error(fake_net):
    fake_net["infos"] = [_V6, _V4]
    first = TimeoutError("v6 timed out")
    fake_net["failures"] = {"2001:db8::1": first, "192.0.2.1": ConnectionRefusedError()}

    with pytest.raises(TimeoutError) as exc:
        http_mod._create_connection(("example.org", 443), 30.0)
    assert exc.value is first


def test_get_falls_back_past_refusing_address(monkeypatch: pytest.MonkeyPatch):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path == "/robots.txt":
                self.send_error(404)
                return
            body = b"listing"
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: object) -> None:
            return

    closed = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    closed.bind(("127.0.0.1", 0))
    dead_port = closed.getsockname()[1]
    closed.close()

    server = HTTPServer(("127.0.0.1", 0), Handler)
    live_port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()

    real_getaddrinfo = socket.getaddrinfo

    def fake_getaddrinfo(host, port, *args, **kwargs):
        if host != "fallback.test":
            return real_getaddrinfo(host, port, *args, **kwargs)
        return [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", dead_port)),
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", live_port)),
        ]

    monkeypatch.setattr(http_mod.socket, "getaddrinfo", fake_getaddrinfo)
    try:
        body = get(
            f"http://fallback.test:{live_port}/kalender",
            HttpConfig(rate_limit_seconds=0),
        )
    finally:
        server.shutdown()
        thread.join(timeout=2)
    assert body == b"listing"
