from __future__ import annotations

import re
from typing import Any

from selectolax.parser import HTMLParser

from chreisplus.register.models import MappingExpression, Source
from chreisplus.transform.normalize import is_usable, normalize_value

_LINE_BREAK_TAG = re.compile(r"<br\s*/?>", flags=re.IGNORECASE)
_BLOCK_BOUNDARY_TAG = re.compile(
    r"</?(?:p|li|div)\b[^>]*>",
    flags=re.IGNORECASE,
)


def html_text(value: Any) -> str:
    with_boundaries = _LINE_BREAK_TAG.sub("\n", str(value))
    with_boundaries = _BLOCK_BOUNDARY_TAG.sub("\n", with_boundaries)
    text = HTMLParser(with_boundaries).text(separator="", strip=False)
    lines = (line.strip() for line in text.splitlines())
    return "\n".join(line for line in lines if line)


TRANSFORMS = {
    "html_text": html_text,
}


def get_by_dotted_path(record: dict, path: str) -> Any:
    current: Any = record
    for part in path.split("."):
        if not isinstance(current, dict) or part not in current:
            return None
        current = current[part]
    return current


def _invalid_keys(expression: dict) -> ValueError:
    keys = ", ".join(sorted(str(key) for key in expression))
    return ValueError(f"invalid mapping expression keys: [{keys}]")


def _condition_matches(raw: dict, condition: Any) -> bool:
    if isinstance(condition, str):
        paths = [condition]
    elif isinstance(condition, list) and all(
        isinstance(path, str) for path in condition
    ):
        paths = condition
    else:
        raise ValueError("invalid mapping when condition")
    return any(
        is_usable(normalize_value(get_by_dotted_path(raw, path))) for path in paths
    )


def evaluate_expression(raw: dict, expression: MappingExpression) -> Any:
    if isinstance(expression, str):
        return get_by_dotted_path(raw, expression)
    if not isinstance(expression, dict):
        raise TypeError(
            f"mapping expression must be a string or object, got "
            f"{type(expression).__name__}"
        )

    keys = set(expression)
    if keys == {"const"}:
        return expression["const"]

    if keys in ({"path"}, {"path", "transform"}):
        path = expression["path"]
        if not isinstance(path, str):
            raise ValueError("mapping expression path must be a string")
        value = get_by_dotted_path(raw, path)
        if "transform" in expression:
            transform_name = expression["transform"]
            if not isinstance(transform_name, str):
                raise ValueError("mapping expression transform must be a string")
            transform = TRANSFORMS.get(transform_name)
            if transform is None:
                raise ValueError(f"unknown mapping transform: {transform_name!r}")
            if value is not None:
                value = transform(value)
        return value

    if keys in ({"object"}, {"object", "when"}):
        fields = expression["object"]
        if not isinstance(fields, dict) or not all(
            isinstance(field, str) for field in fields
        ):
            raise ValueError("mapping object must contain string field names")
        if "when" in expression and not _condition_matches(raw, expression["when"]):
            return None
        values = (
            (field, normalize_value(evaluate_expression(raw, nested)))
            for field, nested in fields.items()
        )
        return {field: value for field, value in values if is_usable(value)}

    if keys == {"list"}:
        entries = expression["list"]
        if not isinstance(entries, list):
            raise ValueError("mapping list must be a list")
        values = (normalize_value(evaluate_expression(raw, entry)) for entry in entries)
        result: list[Any] = []
        for value in values:
            if is_usable(value) and not any(value == seen for seen in result):
                result.append(value)
        return result

    raise _invalid_keys(expression)


def map_record(raw: dict, source: Source) -> dict:
    out: dict = {}
    for field, expression in source.mapping.items():
        value = evaluate_expression(raw, expression)
        if isinstance(expression, dict) and not is_usable(value):
            continue
        out[field] = value

    if source.defaults:
        for key, value in source.defaults.items():
            if out.get(key) is None:
                out[key] = value

    out["lizenz"] = source.lizenz
    out["source"] = source.id
    return out
