from __future__ import annotations

import re
from typing import Any

from selectolax.parser import HTMLParser

from chreisplus.geo.geocode import address_or_none
from chreisplus.register.models import MappingExpression, Source
from chreisplus.transform.normalize import is_usable, normalize_value
from chreisplus.transform.termine import titel_ohne_termin

_LINE_BREAK_TAG = re.compile(r"<br\s*/?>", flags=re.IGNORECASE)
_BLOCK_BOUNDARY_TAG = re.compile(
    r"</?(?:p|li|div)\b[^>]*>",
    flags=re.IGNORECASE,
)
_WHITESPACE = re.compile(r"\s")
_EMPTY_PARENS = re.compile(r"\s*\(\s*\)")


def html_text(value: Any) -> str:
    with_boundaries = _LINE_BREAK_TAG.sub("\n", str(value))
    with_boundaries = _BLOCK_BOUNDARY_TAG.sub("\n", with_boundaries)
    text = HTMLParser(with_boundaries).text(separator="", strip=False)
    lines = (line.strip() for line in text.splitlines())
    return "\n".join(line for line in lines if line)


def collapse_doubled_text(value: Any) -> str:
    """Fold a value that is exactly its own first half repeated twice.

    Exports sometimes concatenate a label with itself. Only an exact repetition
    folds. A repetition separated by whitespace additionally requires the
    repeated unit to contain whitespace itself, so genuine reduplications such
    as "Tam Tam" survive.
    """
    text = str(value)
    stripped = text.strip()
    if not stripped:
        return text
    length = len(stripped)
    half, remainder = divmod(length, 2)
    if remainder == 0 and stripped[:half] == stripped[half:]:
        return stripped[:half]
    for unit_length in range((length - 1) // 2, 0, -1):
        unit = stripped[:unit_length]
        if not stripped.endswith(unit) or not _WHITESPACE.search(unit):
            continue
        if stripped[unit_length:-unit_length].strip() == "":
            return unit
    return text


def drop_null_segments(value: Any) -> str:
    """Remove semicolon-separated segments that are exact null placeholders.

    Real segments keep their position and spelling, so
    "Restaurant_Raumvermietung;NULL" becomes "Restaurant_Raumvermietung" while
    "Restaurant; Kiosk" is returned unchanged.
    """
    text = str(value)
    if ";" not in text:
        return text
    segments = text.split(";")
    return ";".join(
        segment for segment in segments if normalize_value(segment) is not None
    )


def strip_empty_parens(value: Any) -> str:
    return _EMPTY_PARENS.sub("", str(value)).strip()


def _replace_bounded(text: str, needle: str, replacement: str) -> str:
    parts: list[str] = []
    index = 0
    while True:
        found = text.find(needle, index)
        if found < 0:
            parts.append(text[index:])
            return "".join(parts)
        end = found + len(needle)
        before_ok = found == 0 or not text[found - 1].isalnum()
        after_ok = end == len(text) or not text[end].isalnum()
        if before_ok and after_ok:
            parts.append(text[index:found])
            parts.append(replacement)
            index = end
        else:
            parts.append(text[index : found + 1])
            index = found + 1


TRANSFORMS = {
    "html_text": html_text,
    "collapse_doubled_text": collapse_doubled_text,
    "drop_null_segments": drop_null_segments,
    "strip_empty_parens": strip_empty_parens,
    "titel_ohne_termin": titel_ohne_termin,
    "nur_adresse": address_or_none,
}


_LIST_FILTER = re.compile(r"(\w+)\[(\w+)=([^\]]*)\]")
_LIST_ALL = re.compile(r"(\w+)\[\]")


def get_by_dotted_path(record: dict, path: str) -> Any:
    current: Any = record
    parts = path.split(".")
    for position, part in enumerate(parts):
        every = _LIST_ALL.fullmatch(part)
        if every is not None:
            # "categories[].name": the rest of the path read from every list
            # item, the found values as a list
            items = current.get(every.group(1)) if isinstance(current, dict) else None
            if not isinstance(items, list):
                return None
            rest = ".".join(parts[position + 1 :])
            values = [
                item if not rest else get_by_dotted_path(item, rest)
                for item in items
                if isinstance(item, dict) or not rest
            ]
            return [value for value in values if value is not None]
        if isinstance(current, list) and part.isdigit():
            # a numeric segment indexes a list: "attachments.0.url"
            index = int(part)
            if index >= len(current):
                return None
            current = current[index]
            continue
        picked = _LIST_FILTER.fullmatch(part)
        if picked is not None:
            # "elements[class_type=1]": the first list item with that value
            name, field, wanted = picked.groups()
            items = current.get(name) if isinstance(current, dict) else None
            current = next(
                (
                    item
                    for item in items or []
                    if isinstance(item, dict) and str(item.get(field)) == wanted
                ),
                None,
            )
            if current is None:
                return None
            continue
        if not isinstance(current, dict) or part not in current:
            return None
        current = current[part]
    return current


def _invalid_keys(expression: dict) -> ValueError:
    keys = ", ".join(sorted(str(key) for key in expression))
    return ValueError(f"invalid mapping expression keys: [{keys}]")


def _resolve_transforms(value: Any) -> list[Any]:
    """Resolve one transform name or an ordered list of names.

    All names are resolved before any of them runs, so an unknown name fails
    the configuration even when the value at hand is empty.
    """
    if isinstance(value, str):
        names = [value]
    elif (
        isinstance(value, list)
        and value
        and all(isinstance(name, str) for name in value)
    ):
        names = value
    else:
        raise ValueError(
            "mapping expression transform must be a name or a non-empty list of names"
        )
    transforms = []
    for name in names:
        transform = TRANSFORMS.get(name)
        if transform is None:
            raise ValueError(f"unknown mapping transform: {name!r}")
        transforms.append(transform)
    return transforms


def _condition_matches(raw: dict, condition: Any) -> bool:
    """Guard on mapping expressions, not only on raw paths.

    A bare string is a path expression, so existing configurations keep their
    meaning. Allowing full expressions lets a guard evaluate exactly what the
    guarded body will produce, which is what keeps a transformed value from
    passing its guard and then emitting an object without a required field.
    """
    if isinstance(condition, list):
        conditions = condition
    else:
        conditions = [condition]
    if not conditions:
        raise ValueError("invalid mapping when condition")
    return any(
        is_usable(normalize_value(evaluate_expression(raw, condition)))
        for condition in conditions
    )


def _scalar(value: Any, message: str) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(value)
    raise ValueError(message)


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
            for transform in _resolve_transforms(expression["transform"]):
                if value is None:
                    break
                value = transform(value)
        return value

    if keys == {"coalesce"}:
        branches = expression["coalesce"]
        if not isinstance(branches, list) or not branches:
            raise ValueError("mapping coalesce must be a non-empty list")
        for branch in branches:
            value = normalize_value(evaluate_expression(raw, branch))
            if is_usable(value):
                return value
        return None

    if keys == {"join", "separator"}:
        parts = expression["join"]
        separator = expression["separator"]
        if not isinstance(parts, list) or not parts:
            raise ValueError("mapping join must be a non-empty list")
        if not isinstance(separator, str):
            raise ValueError("mapping join separator must be a string")
        values = []
        for part in parts:
            value = _scalar(
                normalize_value(evaluate_expression(raw, part)),
                "mapping join values must be scalars",
            )
            if value is not None and value != "":
                values.append(value)
        return separator.join(values) if values else None

    if keys in ({"lookup", "values"}, {"lookup", "values", "default"}):
        table = expression["values"]
        if (
            not isinstance(table, dict)
            or not table
            or not all(isinstance(code, str) for code in table)
        ):
            raise ValueError(
                "mapping lookup values must be a non-empty object keyed by strings"
            )
        code = _scalar(
            normalize_value(evaluate_expression(raw, expression["lookup"])),
            "mapping lookup source must be a scalar",
        )
        if code is None or code == "":
            return None
        if code in table:
            return table[code]
        return expression.get("default", code)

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

    if keys == {"replace", "from", "to"}:
        needle = expression["from"]
        replacement = expression["to"]
        if not isinstance(needle, str) or needle == "":
            raise ValueError("mapping replace from must be a non-empty string")
        if not isinstance(replacement, str):
            raise ValueError("mapping replace to must be a string")
        value = evaluate_expression(raw, expression["replace"])
        if not isinstance(value, str):
            return value
        return _replace_bounded(value, needle, replacement)

    if keys == {"match", "pattern"}:
        pattern = _compile_match_pattern(expression["pattern"])
        value = evaluate_expression(raw, expression["match"])
        if not isinstance(value, str):
            return None
        found = pattern.search(value)
        if found is None:
            return None
        return found.group(1) if pattern.groups == 1 else found.group(0)

    raise _invalid_keys(expression)


def _compile_match_pattern(pattern: Any) -> re.Pattern[str]:
    """Compile a `match` pattern before any value is read.

    A broken pattern fails the configuration even when the record at hand has
    no value. At most one capturing group is allowed, so it is always clear
    which part of the match the expression yields.
    """
    if not isinstance(pattern, str) or pattern == "":
        raise ValueError("mapping match pattern must be a non-empty string")
    try:
        compiled = re.compile(pattern)
    except re.error as exc:
        raise ValueError(f"mapping match pattern is invalid: {exc}") from exc
    if compiled.groups > 1:
        raise ValueError("mapping match pattern may have at most one group")
    return compiled


def map_record(raw: dict, source: Source) -> dict:
    # ``_organisation`` lets a mapping reuse the source's own organisation
    # fields (``adresse: _organisation.adresse``) instead of repeating them
    scope = {"_organisation": dict(source.organisation or {}), **raw}
    out: dict = {}
    for field, expression in source.mapping.items():
        value = evaluate_expression(scope, expression)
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
