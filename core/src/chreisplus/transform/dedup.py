from __future__ import annotations

import re
import unicodedata

NAME_JACCARD_MIN = 0.8
STOPWORDS = frozenset(
    {
        "spielplatz",
        "park",
        "treff",
        "treffpunkt",
        "quartiertreff",
        "jugendtreff",
        "gz",
    }
)
STREET_CANON = "str"


def _fold_text(titel_de: str) -> str:
    nfkd = unicodedata.normalize("NFKD", titel_de)
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    lowered = stripped.lower().replace("ß", "ss")
    spaced = re.sub(r"[^\w]+", " ", lowered, flags=re.UNICODE)
    return re.sub(r"\s+", " ", spaced).strip()


def name_tokens(titel_de: str) -> frozenset[str]:
    tokens: list[str] = []
    for raw in _fold_text(titel_de).split(" "):
        if not raw:
            continue
        token = STREET_CANON if raw in {"str", "strasse"} else raw
        if token in STOPWORDS:
            continue
        tokens.append(token)
    return frozenset(tokens)


def names_match(a: str, b: str) -> bool:
    left = name_tokens(a)
    right = name_tokens(b)
    if not left or not right:
        return False
    union = left | right
    return len(left & right) / len(union) >= NAME_JACCARD_MIN
