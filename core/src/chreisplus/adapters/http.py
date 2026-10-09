from __future__ import annotations

import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, unquote, urlencode, urlparse, urlunparse
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser

import yaml

_KNOWN_KEYS = frozenset(
    {"user_agent", "timeout_s", "rate_limit_seconds", "max_retries"}
)


@dataclass
class HttpConfig:
    user_agent: str = "chreisplus/0.1"
    timeout_s: float = 30.0
    rate_limit_seconds: float = 1.0
    max_retries: int = 3
    sleep: Callable[[float], None] = time.sleep
    monotonic: Callable[[], float] = time.monotonic
    robots_cache: dict[str, RobotFileParser] = field(default_factory=dict)
    last_start: dict[str, float] = field(default_factory=dict)


def load_http_config(instance_dir: Path) -> HttpConfig:
    path = instance_dir / "http.yml"
    if not path.is_file():
        return HttpConfig()
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if raw is None:
        return HttpConfig()
    if not isinstance(raw, dict):
        raise TypeError(f"{path}: expected mapping, got {type(raw).__name__}")
    unknown = set(raw) - _KNOWN_KEYS
    if unknown:
        raise ValueError(f"unknown http.yml keys: {sorted(unknown)}")
    return HttpConfig(**raw)


def get(url: str, http: HttpConfig | None = None) -> bytes:
    cfg = http if http is not None else HttpConfig()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"unsupported url scheme: {url!r}")
    if not _robots_allowed(cfg, parsed.scheme, parsed.netloc, url):
        raise PermissionError(f"robots.txt disallows {url}")
    return _http_get(url, cfg)


def post(url: str, data: dict[str, str], http: HttpConfig | None = None) -> bytes:
    cfg = http if http is not None else HttpConfig()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"unsupported url scheme: {url!r}")
    if not _robots_allowed(cfg, parsed.scheme, parsed.netloc, url):
        raise PermissionError(f"robots.txt disallows {url}")
    return _http_post(url, data, cfg)


def post_json(
    url: str,
    payload: dict,
    http: HttpConfig | None = None,
    *,
    robots_url: str | None = None,
) -> bytes:
    cfg = http if http is not None else HttpConfig()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError(f"unsupported url scheme: {url!r}")
    policy_url = robots_url or url
    policy = urlparse(policy_url)
    if policy.scheme not in ("http", "https") or not policy.hostname:
        raise ValueError(f"unsupported robots url scheme: {policy_url!r}")
    if not _robots_allowed(cfg, policy.scheme, policy.netloc, policy_url):
        raise PermissionError(f"robots.txt disallows {policy_url}")
    body = json.dumps(payload).encode("utf-8")
    return _http_post_bytes(url, body, "application/json", cfg)


def _robots_allowed(cfg: HttpConfig, scheme: str, netloc: str, url: str) -> bool:
    parser = cfg.robots_cache.get(netloc)
    if parser is None:
        parser = RobotFileParser()
        robots_url = f"{scheme}://{netloc}/robots.txt"
        parser.set_url(robots_url)
        try:
            body = _http_get(robots_url, cfg)
        except HTTPError as exc:
            if exc.code != 404:
                raise
            parser.parse([])
        else:
            parser.parse(body.decode("utf-8", errors="replace").splitlines())
        cfg.robots_cache[netloc] = parser
    return _longest_robots_rule_allows(parser, cfg.user_agent, url)


def _robots_entry_for(parser: RobotFileParser, user_agent: str):
    """Select the robots entry for this UA across Python 3.12 and 3.14+."""
    find = getattr(parser, "_find_entry", None)
    if callable(find):
        return find(user_agent)
    entry = next((item for item in parser.entries if item.applies_to(user_agent)), None)
    if entry is None:
        entry = parser.default_entry
    return entry


def _longest_robots_rule_allows(
    parser: RobotFileParser, user_agent: str, url: str
) -> bool:
    entry = _robots_entry_for(parser, user_agent)
    if entry is None:
        return True

    parsed = urlparse(unquote(url))
    path = quote(parsed.path)
    if parsed.query:
        path += f"?{parsed.query}"
    if not path:
        path = "/"

    matches = (rule for rule in entry.rulelines if path.startswith(rule.path))
    longest = max(
        matches, key=lambda rule: (len(rule.path), rule.allowance), default=None
    )
    return True if longest is None else longest.allowance


def _encoded_request_url(url: str) -> str:
    """Percent-encode path characters urllib rejects (e.g. spaces)."""
    parsed = urlparse(url)
    path = quote(unquote(parsed.path), safe="/:@")
    return urlunparse(
        (
            parsed.scheme,
            parsed.netloc,
            path,
            parsed.params,
            parsed.query,
            parsed.fragment,
        )
    )


def _http_get(url: str, cfg: HttpConfig) -> bytes:
    host = urlparse(url).hostname or ""
    last = cfg.last_start.get(host)
    if last is not None:
        wait = cfg.rate_limit_seconds - (cfg.monotonic() - last)
        if wait > 0:
            cfg.sleep(wait)
    cfg.last_start[host] = cfg.monotonic()

    request = Request(_encoded_request_url(url), headers={"User-Agent": cfg.user_agent})
    attempts = cfg.max_retries + 1
    for i in range(attempts):
        try:
            with urlopen(request, timeout=cfg.timeout_s) as response:
                return response.read()
        except HTTPError as exc:
            if exc.code != 429 and not (500 <= exc.code <= 599):
                raise
            if i == attempts - 1:
                raise
            wait = cfg.rate_limit_seconds
            retry_after = (
                exc.headers.get("Retry-After") if exc.headers is not None else None
            )
            if retry_after is not None and retry_after.strip().isdigit():
                wait = int(retry_after)
            cfg.sleep(wait)
            cfg.last_start[host] = cfg.monotonic()
    raise RuntimeError("unreachable")


def _http_post(url: str, data: dict[str, str], cfg: HttpConfig) -> bytes:
    body = urlencode(data).encode("utf-8")
    return _http_post_bytes(url, body, "application/x-www-form-urlencoded", cfg)


def _http_post_bytes(
    url: str, body: bytes, content_type: str, cfg: HttpConfig
) -> bytes:
    host = urlparse(url).hostname or ""
    last = cfg.last_start.get(host)
    if last is not None:
        wait = cfg.rate_limit_seconds - (cfg.monotonic() - last)
        if wait > 0:
            cfg.sleep(wait)
    cfg.last_start[host] = cfg.monotonic()

    request = Request(
        _encoded_request_url(url),
        data=body,
        headers={
            "User-Agent": cfg.user_agent,
            "Content-Type": content_type,
        },
        method="POST",
    )
    attempts = cfg.max_retries + 1
    for i in range(attempts):
        try:
            with urlopen(request, timeout=cfg.timeout_s) as response:
                return response.read()
        except HTTPError as exc:
            if exc.code != 429 and not (500 <= exc.code <= 599):
                raise
            if i == attempts - 1:
                raise
            wait = cfg.rate_limit_seconds
            retry_after = (
                exc.headers.get("Retry-After") if exc.headers is not None else None
            )
            if retry_after is not None and retry_after.strip().isdigit():
                wait = int(retry_after)
            cfg.sleep(wait)
            cfg.last_start[host] = cfg.monotonic()
    raise RuntimeError("unreachable")
