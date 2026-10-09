import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

from chreisplus.adapters.http import HttpConfig, post, post_json


def test_post_sends_form_body_and_user_agent():
    seen: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            seen["body"] = self.rfile.read(length).decode()
            seen["ua"] = self.headers.get("User-Agent")
            seen["ct"] = self.headers.get("Content-Type")
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok":true}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        cfg = HttpConfig(
            user_agent="chreisplus-test/0.1", rate_limit_seconds=0, max_retries=0
        )
        from urllib.robotparser import RobotFileParser

        rp = RobotFileParser()
        rp.parse("User-agent: *\nAllow: /\n".splitlines())
        cfg.robots_cache[f"127.0.0.1:{port}"] = rp
        body = post(
            f"http://127.0.0.1:{port}/wp/wp-admin/admin-ajax.php",
            {"action": "more_post_ajax", "nonce": "abc", "params[page]": "1"},
            cfg,
        )
        assert body == b'{"ok":true}'
        assert seen["ua"] == "chreisplus-test/0.1"
        assert "application/x-www-form-urlencoded" in (seen["ct"] or "")
        assert "action=more_post_ajax" in seen["body"]
        assert "nonce=abc" in seen["body"]
    finally:
        server.shutdown()


def test_post_json_sends_json_body_and_user_agent():
    seen: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            seen["body"] = self.rfile.read(length).decode()
            seen["ua"] = self.headers.get("User-Agent")
            seen["ct"] = self.headers.get("Content-Type")
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"data":{"ok":true}}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        cfg = HttpConfig(
            user_agent="chreisplus-test/0.1", rate_limit_seconds=0, max_retries=0
        )
        from urllib.robotparser import RobotFileParser

        rp = RobotFileParser()
        rp.parse("User-agent: *\nAllow: /\n".splitlines())
        cfg.robots_cache[f"127.0.0.1:{port}"] = rp
        body = post_json(
            f"http://127.0.0.1:{port}/api",
            {"query": "{ ping }"},
            cfg,
        )
        assert body == b'{"data":{"ok":true}}'
        assert seen["ua"] == "chreisplus-test/0.1"
        assert seen["ct"] == "application/json"
        assert json.loads(seen["body"]) == {"query": "{ ping }"}
    finally:
        server.shutdown()


def test_post_json_checks_robots_url_not_request_url():
    seen: dict = {}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            seen["path"] = self.path
            self.rfile.read(length)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"data":{"ok":true}}')

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        cfg = HttpConfig(
            user_agent="chreisplus-test/0.1", rate_limit_seconds=0, max_retries=0
        )
        from urllib.robotparser import RobotFileParser

        rp = RobotFileParser()
        rp.parse(
            "User-agent: *\nDisallow: /api\nAllow: /meetings\n".splitlines()
        )
        cfg.robots_cache[f"127.0.0.1:{port}"] = rp
        post_json(
            f"http://127.0.0.1:{port}/api",
            {"query": "{ ping }"},
            cfg,
            robots_url=f"http://127.0.0.1:{port}/meetings",
        )
        assert seen["path"] == "/api"
    finally:
        server.shutdown()
