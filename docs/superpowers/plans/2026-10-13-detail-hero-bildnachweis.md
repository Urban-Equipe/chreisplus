# Detail-hero Bildnachweis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stamp licence and author on each published image at ingest, and show a compact Bildnachweis `i` on every real detail-hero photo.

**Architecture:** Persist `bild_lizenz` plus existing `bild_urheber` / `bild_quelle_url` on the image. Quelle `fotos:` carries operator rights (CC-BY-SA Urban Equipe) so overlays do not inherit Open Data CC0. ZIP/HTTP/static copy Quelle `bildrechte` and organisation name. The web formats that image object only — no Quelle register lookup — and a native `<details>` sits on the photo.

**Tech Stack:** Python 3.14, JSON Schema draft 2020-12, pytest via `cd core && uv run pytest`, Astro + Vitest in `core/web` (`npm test`).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-10-13-detail-hero-bildnachweis-design.md`
- Offline tests only; no live fetches.
- `core/` never imports `instance-zuerich/`.
- Image licence tokens: `cc0`, `cc-by-sa-4.0`, `urheberrecht-vorbehalten`. Do not store `keine` on the image.
- Do not copy Quelle dataset `lizenz` onto the image.
- Do not look up Quelle organisation at render time.
- No control on list cards, start highlights, share-preview, JSON-LD, category fallback art, or tint heroes.
- MapLibre attribution stays as it is.
- No extra JS for the toggle; native `<details>`.
- Copy is German: `Quelle`, `Lizenz`, `Bildnachweis`, `CC-BY-SA 4.0`, `CC0 1.0`, `Urheberrecht vorbehalten`.
- CC deeds: `https://creativecommons.org/licenses/by-sa/4.0/deed.de` and `https://creativecommons.org/publicdomain/zero/1.0/deed.de`.
- Live re-ingest of photo sources is **after merge**, not a CI task.
- Tests: `cd core && uv run pytest …` and `cd core/web && npm test -- …`.

## File map

| File | Responsibility |
|---|---|
| `core/schemas/quelle.json` | `fotos` requires `lizenz`, `urheber`, `quelle_url` |
| `core/schemas/treffpunkt.json`, `core/schemas/aktivitaet.json` | optional `bild_lizenz` on `bilder[]` |
| `core/src/chreisplus/register/models.py` | `LocalFotos` fields |
| `core/src/chreisplus/register/loader.py` | load and validate those fields |
| `core/src/chreisplus/media/rights.py` | ZIP/HTTP/static urheber + lizenz |
| `core/src/chreisplus/media/local_fotos.py` | overlay writes fotos rights |
| `core/src/chreisplus/media/zip_images.py`, `http_images.py`, `static_images.py` | call `image_rights` |
| `instance-zuerich/quellen/stadt-zuerich-{park,spielplaetze,quartiertreff,jugendtreff}.yml` | operator `fotos` rights |
| `core/web/src/lib/detail/bild-nachweis.ts` | view-model from one `Bild` |
| `core/web/src/lib/theme/resolve-image.ts` | `Bild` fields + `attributingBild` |
| `core/web/src/lib/liste/card.ts` | `imageNachweis` on detail `cardModel` |
| `core/web/src/components/BildNachweis.astro` | compact `i` toggle |
| `core/web/src/styles/liste.css` | photo wrap + `.bild-nachweis` |
| `core/web/src/pages/de/{treffpunkt,aktivitaet,ressource}/[slug].astro` | wrap `<img>`, render component |
| Tests listed per task | |

Do not split `card.ts`. Do not add `bilder` to `ressource.json`.

---

### Task 1: Schema, loader, operator YAML

**Files:**
- Modify: `core/schemas/quelle.json` (`fotos` property)
- Modify: `core/schemas/treffpunkt.json` (`bilder.items.properties`)
- Modify: `core/schemas/aktivitaet.json` (`bilder.items.properties`)
- Modify: `core/src/chreisplus/register/models.py` (`LocalFotos`)
- Modify: `core/src/chreisplus/register/loader.py` (`_load_fotos`)
- Modify: `core/tests/register/test_loader.py` (`FOTOS_YML` and fotos tests)
- Modify: `core/tests/transform/test_validate.py` (`test_treffpunkt_and_aktivitaet_accept_optional_bilder`)
- Modify: `core/tests/test_zuerich_opendata_quellen_load.py` (assert new fotos fields)
- Modify: `instance-zuerich/quellen/stadt-zuerich-park.yml`
- Modify: `instance-zuerich/quellen/stadt-zuerich-spielplaetze.yml`
- Modify: `instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml`
- Modify: `instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml`

**Interfaces:**
- Consumes: existing `LocalFotos(herkunft, dateien)`, `validate_quelle`, `validate_entity`
- Produces: `LocalFotos(herkunft: str, lizenz: str, urheber: str, quelle_url: str, dateien: dict[str, str])`; `bilder[].bild_lizenz` optional enum; `fotos.lizenz` / `urheber` / `quelle_url` required on Quelle

- [ ] **Step 1: Write the failing loader and entity-schema tests**

Replace `FOTOS_YML` in `core/tests/register/test_loader.py` with:

```python
FOTOS_YML = """\
id: places
name: Places
organisation:
  name: City
adapter: geojson
url: file:places.geojson
frequenz: monatlich
entitaet: treffpunkt
external_id: properties.poi_id
mapping:
  titel: properties.name
fotos:
  herkunft: erlaubnis
  lizenz: cc-by-sa-4.0
  urheber: "Urban Equipe, 2026"
  quelle_url: https://urban-equipe.ch
  dateien:
    pa046: assets/park.jpeg
lizenz: cc0
bildrechte: keine
aktiv: true
"""
```

Update `test_loads_fotos_next_to_the_source`:

```python
    assert source.fotos.lizenz == "cc-by-sa-4.0"
    assert source.fotos.urheber == "Urban Equipe, 2026"
    assert source.fotos.quelle_url == "https://urban-equipe.ch"
```

Add:

```python
def test_fotos_rejects_missing_or_non_http_quelle_url(tmp_path: Path):
    path = tmp_path / "places.yml"
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "park.jpeg").write_bytes(JPEG_MAGIC)
    broken = FOTOS_YML.replace(
        "quelle_url: https://urban-equipe.ch",
        "quelle_url: /not-a-url",
    )
    path.write_text(broken, encoding="utf-8")
    with pytest.raises(ValueError, match="quelle_url"):
        load_quelle_file(path)
```

In `core/tests/transform/test_validate.py`, extend the accepted `bild` with `"bild_lizenz": "cc-by-sa-4.0"` and add:

```python
def test_bilder_reject_unknown_lizenz():
    for entity_type, doc in (("treffpunkt", _base_tp()), ("aktivitaet", _base_ak())):
        doc["bilder"] = [{"bild_herkunft": "erlaubnis", "bild_lizenz": "cc-by"}]
        assert validate_entity(doc, entity_type, ALLOWED)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core && uv run pytest tests/register/test_loader.py::test_loads_fotos_next_to_the_source tests/register/test_loader.py::test_fotos_rejects_missing_or_non_http_quelle_url tests/transform/test_validate.py::test_bilder_reject_unknown_lizenz -v`

Expected: FAIL (`lizenz` / `quelle_url` / `bild_lizenz` missing from models or schema).

- [ ] **Step 3: Schema, model, loader**

`LocalFotos` in `core/src/chreisplus/register/models.py`:

```python
@dataclass(frozen=True)
class LocalFotos:
    herkunft: str
    lizenz: str
    urheber: str
    quelle_url: str
    dateien: dict[str, str]
```

`fotos` in `core/schemas/quelle.json` — `required` becomes `["herkunft", "lizenz", "urheber", "quelle_url", "dateien"]` and properties gain:

```json
"lizenz": {
  "type": "string",
  "enum": ["cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten"]
},
"urheber": {"type": "string", "minLength": 1},
"quelle_url": {
  "type": "string",
  "pattern": "^https?://.+",
  "minLength": 8
}
```

On `bilder.items.properties` in `core/schemas/treffpunkt.json` and `core/schemas/aktivitaet.json`:

```json
"bild_lizenz": {
  "type": ["string", "null"],
  "enum": ["cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten", null]
}
```

`_load_fotos` in `core/src/chreisplus/register/loader.py` (keep NFC path handling). After reading `item`:

```python
from urllib.parse import urlparse

_FOTO_LIZENZ = frozenset({"cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten"})


def _load_fotos(raw: dict, quelle_path: Path) -> LocalFotos | None:
    item = raw.get("fotos")
    if item is None:
        return None
    lizenz = item["lizenz"]
    if lizenz not in _FOTO_LIZENZ:
        raise ValueError(f"fotos lizenz is not supported: {lizenz}")
    urheber = item["urheber"]
    if not isinstance(urheber, str) or urheber.strip() == "":
        raise ValueError("fotos urheber must be a non-empty string")
    quelle_url = item["quelle_url"]
    parsed = urlparse(quelle_url)
    if parsed.scheme not in ("http", "https") or parsed.netloc == "":
        raise ValueError(f"fotos quelle_url must be an http(s) URL: {quelle_url}")
    dateien: dict[str, str] = {}
    for key, rel in item["dateien"].items():
        resolved = _resolve_source_file(quelle_path, rel, kind="fotos")
        if not resolved.is_file():
            raise ValueError(f"fotos file not found: {rel}")
        body = resolved.read_bytes()
        if _foto_extension(body) is None:
            raise ValueError(f"fotos file is not a JPEG, PNG or WebP: {rel}")
        dateien[str(key)] = str(resolved)
    return LocalFotos(
        herkunft=item["herkunft"],
        lizenz=lizenz,
        urheber=urheber,
        quelle_url=quelle_url,
        dateien=dateien,
    )
```

On each of the four Zürich `fotos:` blocks, immediately after `herkunft: erlaubnis` add:

```yaml
  lizenz: cc-by-sa-4.0
  urheber: "Urban Equipe, 2026"
  quelle_url: https://urban-equipe.ch
```

In `test_zuerich_opendata_quellen_load.py` after the existing `park.fotos` asserts:

```python
    assert park.fotos.lizenz == "cc-by-sa-4.0"
    assert park.fotos.urheber == "Urban Equipe, 2026"
    assert park.fotos.quelle_url == "https://urban-equipe.ch"
```

(Same three asserts for `spielplaetze`, `quartiertreff`, `jugendtreff`.)

Update `_source()` in `core/tests/media/test_local_fotos.py` so `LocalFotos(...)` passes the new fields (same values as the operator YAML). Do not change overlay assertions yet — Task 2 does that.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest tests/register/test_loader.py tests/transform/test_validate.py tests/test_zuerich_opendata_quellen_load.py -v`

Expected: PASS. Also run `cd core && uv run ruff check && uv run ruff format --check`.

- [ ] **Step 5: Commit**

```bash
git add core/schemas/quelle.json core/schemas/treffpunkt.json core/schemas/aktivitaet.json \
  core/src/chreisplus/register/models.py core/src/chreisplus/register/loader.py \
  core/tests/register/test_loader.py core/tests/transform/test_validate.py \
  core/tests/test_zuerich_opendata_quellen_load.py \
  instance-zuerich/quellen/stadt-zuerich-park.yml \
  instance-zuerich/quellen/stadt-zuerich-spielplaetze.yml \
  instance-zuerich/quellen/stadt-zuerich-quartiertreff.yml \
  instance-zuerich/quellen/stadt-zuerich-jugendtreff.yml
git commit -m "$(cat <<'EOF'
Require licence and author on Quelle fotos and entity images.

EOF
)"
```

---

### Task 2: Overlay stamps operator rights

**Files:**
- Modify: `core/src/chreisplus/media/local_fotos.py` (the `_media.bilder` dict)
- Modify: `core/tests/media/test_local_fotos.py`

**Interfaces:**
- Consumes: `LocalFotos.lizenz`, `.urheber`, `.quelle_url` from Task 1
- Produces: overlay `_media.bilder[0]` with `bild_lizenz`, `bild_urheber`, `bild_quelle_url` from `source.fotos` (replaces ZIP/HTTP rights for that record)

- [ ] **Step 1: Write the failing overlay assertions**

`_source` in `core/tests/media/test_local_fotos.py`:

```python
        fotos=LocalFotos(
            herkunft="erlaubnis",
            lizenz="cc-by-sa-4.0",
            urheber="Urban Equipe, 2026",
            quelle_url="https://urban-equipe.ch",
            dateien=dateien,
        ),
```

In `test_overlay_attaches_matching_file_and_skips_the_rest`, extend the expected `_media.bilder` item:

```python
            "bild_quelle_url": "https://urban-equipe.ch",
            "bild_herkunft": "erlaubnis",
            "bild_urheber": "Urban Equipe, 2026",
            "bild_lizenz": "cc-by-sa-4.0",
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core && uv run pytest tests/media/test_local_fotos.py::test_overlay_attaches_matching_file_and_skips_the_rest -v`

Expected: FAIL (`bild_quelle_url` is `None` / `bild_lizenz` missing).

- [ ] **Step 3: Write the overlay dict from `fotos`**

In `overlay_local_fotos`, the bilder item becomes:

```python
            record["_media"] = {
                "bilder": [
                    {
                        "bild_url": f"/bilder/{source.id}/{filename}",
                        "bild_quelle_url": fotos.quelle_url,
                        "bild_herkunft": fotos.herkunft,
                        "bild_urheber": fotos.urheber,
                        "bild_lizenz": fotos.lizenz,
                    }
                ]
            }
```

`fotos` is already non-None here.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core && uv run pytest tests/media/test_local_fotos.py -v`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/media/local_fotos.py core/tests/media/test_local_fotos.py
git commit -m "$(cat <<'EOF'
Stamp CC-BY-SA and Urban Equipe onto overlay photos.

EOF
)"
```

---

### Task 3: ZIP, HTTP, and static copy Quelle photo rights

**Files:**
- Create: `core/src/chreisplus/media/rights.py`
- Create: `core/tests/media/test_rights.py`
- Modify: `core/src/chreisplus/media/zip_images.py` (the `bilder_by_key[key].append` dict)
- Modify: `core/src/chreisplus/media/http_images.py` (`_bilder_item`)
- Modify: `core/src/chreisplus/media/static_images.py` (`item` dict)
- Modify: `core/tests/media/test_zip_images.py` (expected `_media` / `bilder_by_key` dicts)
- Modify: `core/tests/media/test_http_images.py` (every expected image dict)
- Modify: `core/tests/media/test_static_images.py` (expected item)
- Modify: any other test that snapshots `"bild_urheber": None` on a ZIP/HTTP/static image after seeing failures in Step 4

**Interfaces:**
- Consumes: `Source.organisation["name"]`, `Source.bildrechte`
- Produces: `image_rights(source: Source) -> dict[str, object]` with `bild_urheber` (`str | None`) and optional `bild_lizenz`

- [ ] **Step 1: Write the failing unit test**

`core/tests/media/test_rights.py`:

```python
from chreisplus.media.rights import image_rights
from chreisplus.register.models import Source


def _source(*, bildrechte: str, name: object = "Stadt Zürich") -> Source:
    return Source(
        id="places",
        name="Places",
        organisation={"name": name},
        adapter="geojson",
        url="file:places.geojson",
        frequenz="monatlich",
        entitaet="treffpunkt",
        external_id_path="properties.poi_id",
        mapping={},
        kategorien_mapping=None,
        defaults=None,
        lizenz="cc0",
        bildrechte=bildrechte,
        aktiv=True,
    )


def test_image_rights_copies_cc0_and_organisation_name():
    assert image_rights(_source(bildrechte="cc0")) == {
        "bild_urheber": "Stadt Zürich",
        "bild_lizenz": "cc0",
    }


def test_image_rights_copies_reserved_copyright():
    assert image_rights(_source(bildrechte="urheberrecht-vorbehalten")) == {
        "bild_urheber": "Stadt Zürich",
        "bild_lizenz": "urheberrecht-vorbehalten",
    }


def test_image_rights_omits_keine_and_unknown_tokens():
    assert image_rights(_source(bildrechte="keine")) == {
        "bild_urheber": "Stadt Zürich",
    }
    assert "bild_lizenz" not in image_rights(_source(bildrechte="custom"))


def test_image_rights_skips_blank_organisation_name():
    assert image_rights(_source(bildrechte="cc0", name="  ")) == {
        "bild_lizenz": "cc0",
        "bild_urheber": None,
    }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core && uv run pytest tests/media/test_rights.py -v`

Expected: FAIL (`ModuleNotFoundError: image_rights`).

- [ ] **Step 3: Implement `image_rights` and merge it into the three media writers**

`core/src/chreisplus/media/rights.py`:

```python
from __future__ import annotations

from chreisplus.register.models import Source

_BILD_LIZENZ = frozenset({"cc0", "cc-by-sa-4.0", "urheberrecht-vorbehalten"})


def image_rights(source: Source) -> dict[str, object]:
    raw_name = source.organisation.get("name") if source.organisation else None
    urheber = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    out: dict[str, object] = {"bild_urheber": urheber}
    if source.bildrechte in _BILD_LIZENZ:
        out["bild_lizenz"] = source.bildrechte
    return out
```

ZIP append dict, HTTP `_bilder_item` return, and static `item` each keep `bild_url`, `bild_quelle_url`, `bild_herkunft` as today and spread `**image_rights(source)` instead of `"bild_urheber": None`.

Do **not** change `bild_quelle_url` (still the zip URL, remote image URL, or `None` for static).

- [ ] **Step 4: Run tests and fix snapshots**

Run: `cd core && uv run pytest tests/media/test_rights.py tests/media/test_zip_images.py tests/media/test_http_images.py tests/media/test_static_images.py -v`

Expected: `test_rights` PASS; ZIP/HTTP/static FAIL on dict equality until snapshots add `bild_urheber` (organisation name from that test's `Source`) and `bild_lizenz` when that source's `bildrechte` is `cc0` or `urheberrecht-vorbehalten`. HTTP `_source()` uses `bildrechte="urheberrecht-vorbehalten"` and `organisation={"name": "Org"}` — expected image dicts become `"bild_urheber": "Org", "bild_lizenz": "urheberrecht-vorbehalten"`. ZIP `source_with` uses `"City"` and `open_data` media with typical `bildrechte="cc0"` — match whatever `Source.bildrechte` that helper already sets. Static test source uses `urheberrecht-vorbehalten`.

Then: `cd core && uv run pytest tests/media tests/test_runner.py tests/test_e2e_gz_zh.py tests/test_e2e_zuerich_opendata.py -q`

Fix any remaining image-dict snapshots the same way. Do not add `bild_lizenz` when `bildrechte` is `keine`.

- [ ] **Step 5: Commit**

```bash
git add core/src/chreisplus/media/rights.py core/src/chreisplus/media/zip_images.py \
  core/src/chreisplus/media/http_images.py core/src/chreisplus/media/static_images.py \
  core/tests/media/
git add -u core/tests
git commit -m "$(cat <<'EOF'
Copy organisation name and photo licence onto ZIP and HTTP images.

EOF
)"
```

---

### Task 4: Formatter and which `Bild` the hero uses

**Files:**
- Create: `core/web/src/lib/detail/bild-nachweis.ts`
- Create: `core/web/test/bild-nachweis.test.ts`
- Modify: `core/web/src/lib/theme/resolve-image.ts` (`Bild` + `attributingBild`)
- Modify: `core/web/src/lib/liste/card.ts` (`CardModel.imageNachweis`)
- Modify: `core/web/test/theme-image.test.ts` (attributing cascade)
- Modify: `core/web/test/detail.test.ts` (`imageNachweis` on the park hero / tint cases)

**Interfaces:**
- Consumes: entity `bilder[]` entries (`bild_url`, `bild_quelle_url`, `bild_urheber`, `bild_lizenz`)
- Produces:

```ts
export type BildLizenz = "cc0" | "cc-by-sa-4.0" | "urheberrecht-vorbehalten";

export type BildNachweis = {
  quelleText: string | null;
  quelleHref: string | null;
  lizenzLabel: string | null;
  lizenzHref: string | null;
};

export function bildNachweis(bild: Bild | null | undefined): BildNachweis | null;

export function attributingBild(args: ResolveCardImageArgs): Bild | null;
```

`CardModel` gains `imageNachweis: BildNachweis | null`. List `card` context always sets it `null`. Detail context sets it from `bildNachweis(attributingBild(...))` only when `image.kind === "url"`.

- [ ] **Step 1: Write the failing formatter and cascade tests**

`core/web/test/bild-nachweis.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { bildNachweis } from "../src/lib/detail/bild-nachweis";

describe("bildNachweis", () => {
  it("returns CC-BY-SA deed and Urban Equipe source", () => {
    expect(
      bildNachweis({
        bild_url: "/bilder/park.jpg",
        bild_urheber: "Urban Equipe, 2026",
        bild_quelle_url: "https://urban-equipe.ch",
        bild_lizenz: "cc-by-sa-4.0",
      }),
    ).toEqual({
      quelleText: "Urban Equipe, 2026",
      quelleHref: "https://urban-equipe.ch",
      lizenzLabel: "CC-BY-SA 4.0",
      lizenzHref: "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
    });
  });

  it("returns CC0 deed", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://data.stadt-zuerich.ch/images.zip",
        bild_lizenz: "cc0",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://data.stadt-zuerich.ch/images.zip",
      lizenzLabel: "CC0 1.0",
      lizenzHref: "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
    });
  });

  it("shows reserved copyright without a licence href", () => {
    expect(
      bildNachweis({
        bild_urheber: "Zürcher Gemeinschaftszentren",
        bild_quelle_url: "https://gz-zh.ch/photo.jpg",
        bild_lizenz: "urheberrecht-vorbehalten",
      }),
    ).toEqual({
      quelleText: "Zürcher Gemeinschaftszentren",
      quelleHref: "https://gz-zh.ch/photo.jpg",
      lizenzLabel: "Urheberrecht vorbehalten",
      lizenzHref: null,
    });
  });

  it("omits the licence line when lizenz is missing", () => {
    expect(
      bildNachweis({
        bild_urheber: "Stadt Zürich",
        bild_quelle_url: "https://example.org",
      }),
    ).toEqual({
      quelleText: "Stadt Zürich",
      quelleHref: "https://example.org",
      lizenzLabel: null,
      lizenzHref: null,
    });
  });

  it("does not link javascript or relative quelle URLs", () => {
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "javascript:alert(1)",
      })?.quelleHref,
    ).toBeNull();
    expect(
      bildNachweis({
        bild_urheber: "Ada",
        bild_quelle_url: "/bilder/x.jpg",
      })?.quelleHref,
    ).toBeNull();
  });

  it("returns null when there is nothing to show", () => {
    expect(bildNachweis({})).toBeNull();
    expect(bildNachweis(null)).toBeNull();
  });
});
```

In `core/web/test/theme-image.test.ts` add (next to the Aktivität fallback case):

```ts
import { attributingBild } from "../src/lib/theme/resolve-image";

  it("attributes the Treffpunkt photo when an Aktivität has none of its own", () => {
    const place = {
      bild_url: "/place.webp",
      bild_urheber: "Urban Equipe, 2026",
      bild_lizenz: "cc-by-sa-4.0" as const,
      bild_quelle_url: "https://urban-equipe.ch",
    };
    expect(
      attributingBild({
        typeKey: "aktivitaet",
        treffpunktBilder: [place],
        primaryKategorie: "food",
        fallbacks,
        alt: "Gemeinsam kochen",
      }),
    ).toEqual(place);
  });

  it("does not attribute category fallback artwork", () => {
    expect(
      attributingBild({
        typeKey: "aktivitaet",
        primaryKategorie: "food",
        fallbacks,
        alt: "Kochen",
      }),
    ).toBeNull();
  });
```

In `core/web/test/detail.test.ts` `mini-instance Treffpunkt fixture`, after the `image` expect, also expect `imageNachweis` to be `null` for `{ bild_url: "/bilder/src-a/park.jpg" }` with no urheber/lizenz. Add a case with urheber + `cc-by-sa-4.0` that equals the formatter output. Tint/none heroes: `imageNachweis` is `null`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/bild-nachweis.test.ts test/theme-image.test.ts test/detail.test.ts`

Expected: FAIL (`bildNachweis` / `attributingBild` not exported; `imageNachweis` missing).

- [ ] **Step 3: Implement formatter, cascade, and `cardModel` field**

Extend `Bild` in `core/web/src/lib/theme/resolve-image.ts`:

```ts
export type Bild = {
  bild_url?: string | null;
  bild_quelle_url?: string | null;
  bild_urheber?: string | null;
  bild_lizenz?: "cc0" | "cc-by-sa-4.0" | "urheberrecht-vorbehalten" | null;
};
```

Add `attributingBild` in the same file, mirroring `resolveCardImage`'s **entity** cascade only (own local `bild_url`, else Aktivität → first local Treffpunkt `bild_url`). Return `null` for ressource, tint, and category fallbacks. Reuse `isLocalImageSrc`.

`core/web/src/lib/detail/bild-nachweis.ts`:

```ts
import type { Bild } from "../theme/resolve-image";

export type BildNachweis = {
  quelleText: string | null;
  quelleHref: string | null;
  lizenzLabel: string | null;
  lizenzHref: string | null;
};

const HTTP = /^https?:\/\//i;

const LIZENZ: Record<
  "cc0" | "cc-by-sa-4.0" | "urheberrecht-vorbehalten",
  { label: string; href: string | null }
> = {
  "cc-by-sa-4.0": {
    label: "CC-BY-SA 4.0",
    href: "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
  },
  cc0: {
    label: "CC0 1.0",
    href: "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
  },
  "urheberrecht-vorbehalten": {
    label: "Urheberrecht vorbehalten",
    href: null,
  },
};

export function bildNachweis(bild: Bild | null | undefined): BildNachweis | null {
  if (bild == null) return null;
  const quelleText =
    typeof bild.bild_urheber === "string" && bild.bild_urheber.trim() !== ""
      ? bild.bild_urheber
      : null;
  const quelleHref =
    typeof bild.bild_quelle_url === "string" && HTTP.test(bild.bild_quelle_url)
      ? bild.bild_quelle_url
      : null;
  const lizenz =
    bild.bild_lizenz === "cc0" ||
    bild.bild_lizenz === "cc-by-sa-4.0" ||
    bild.bild_lizenz === "urheberrecht-vorbehalten"
      ? LIZENZ[bild.bild_lizenz]
      : null;
  if (quelleText === null && quelleHref === null && lizenz === null) {
    return null;
  }
  return {
    quelleText,
    quelleHref,
    lizenzLabel: lizenz?.label ?? null,
    lizenzHref: lizenz?.href ?? null,
  };
}
```

In `cardModel`, after `image` is resolved, if `imageContext === "detail"` and `image.kind === "url"`:

```ts
  const imageNachweis =
    imageContext === "detail" && image.kind === "url"
      ? bildNachweis(
          attributingBild({
            typeKey: type,
            bilder: bilderOf(entity),
            treffpunktBilder: bilderOf(treffpunktEntity),
            primaryKategorie,
            fallbacks: themeAssets.fallbacks,
            alt: titelDe(entity),
            context: imageContext,
          }),
        )
      : null;
```

Add `imageNachweis` to the returned object and to `CardModel` (`BildNachweis | null`). Any test that `toEqual`s a full `cardModel(...)` must include `imageNachweis: null` (or the real object). Prefer asserting `.imageNachweis` only.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/bild-nachweis.test.ts test/theme-image.test.ts test/detail.test.ts test/liste.test.ts`

Expected: PASS. Run `npm run lint` in `core/web` if a snapshot missed `imageNachweis`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/detail/bild-nachweis.ts core/web/test/bild-nachweis.test.ts \
  core/web/src/lib/theme/resolve-image.ts core/web/src/lib/liste/card.ts \
  core/web/test/theme-image.test.ts core/web/test/detail.test.ts
git commit -m "$(cat <<'EOF'
Format Bildnachweis from the photo that is actually on the hero.

EOF
)"
```

---

### Task 5: Compact `i` on the three detail heroes

**Files:**
- Create: `core/web/src/components/BildNachweis.astro`
- Modify: `core/web/src/styles/liste.css` (after `.detail-hero__bild`)
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/src/pages/de/aktivitaet/[slug].astro`
- Modify: `core/web/src/pages/de/ressource/[slug].astro`
- Modify: `core/web/test/eintrags-karte.test.ts` (source contains wrap + component)
- Modify: `core/web/test/detail.test.ts` or `core/web/test/reference-layout.test.ts` only if those files already snapshot hero markup

**Interfaces:**
- Consumes: `CardModel.imageNachweis: BildNachweis | null`, `externalLinkAttrs(href, pageUrl)`
- Produces: `<details class="bild-nachweis">` inside `.detail-hero__media` wrapping the `<img>`

- [ ] **Step 1: Write the failing markup tests**

In `core/web/test/eintrags-karte.test.ts` inside `gives every detail type a themed hero and marker link`, also assert each of the three `[slug].astro` files contains `detail-hero__media` and `BildNachweis`.

Add a CSS test in the same file or `detail.test.ts`:

```ts
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    expect(css).toMatch(/\.detail-hero__media\s*\{[^}]*position:\s*relative/s);
    expect(css).toMatch(/\.bild-nachweis\s*\{[^}]*position:\s*absolute/s);
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd core/web && npm test -- test/eintrags-karte.test.ts`

Expected: FAIL (`detail-hero__media` / `BildNachweis` missing).

- [ ] **Step 3: Component, CSS, pages**

`core/web/src/components/BildNachweis.astro`:

```astro
---
import { externalLinkAttrs } from "../lib/external-link";
import type { BildNachweis } from "../lib/detail/bild-nachweis";

interface Props {
  nachweis: BildNachweis | null;
  pageUrl: string;
}

const { nachweis, pageUrl } = Astro.props;
if (nachweis === null) return;
const quelleAttrs =
  nachweis.quelleHref === null
    ? undefined
    : externalLinkAttrs(nachweis.quelleHref, pageUrl);
const lizenzAttrs =
  nachweis.lizenzHref === null
    ? undefined
    : externalLinkAttrs(nachweis.lizenzHref, pageUrl);
---

<details class="bild-nachweis">
  <summary aria-label="Bildnachweis"><span aria-hidden="true">i</span></summary>
  <div class="bild-nachweis__panel">
    {nachweis.quelleText !== null && (
      <p>
        Quelle:{" "}
        {nachweis.quelleHref !== null ? (
          <a href={nachweis.quelleHref} {...quelleAttrs}>{nachweis.quelleText}</a>
        ) : (
          nachweis.quelleText
        )}
      </p>
    )}
    {nachweis.lizenzLabel !== null && (
      <p>
        Lizenz:{" "}
        {nachweis.lizenzHref !== null ? (
          <a href={nachweis.lizenzHref} {...lizenzAttrs}>{nachweis.lizenzLabel}</a>
        ) : (
          nachweis.lizenzLabel
        )}
      </p>
    )}
  </div>
</details>
```

If Astro rejects `if (nachweis === null) return;` in the frontmatter, wrap the markup in `{nachweis !== null && ( ... )}` instead.

CSS in `core/web/src/styles/liste.css` after `.detail-hero__bild` (tokens already used on the map: `--color-ink`, `--color-paper`, `--focus-color`):

```css
.detail-hero__media {
  position: relative;
}

.bild-nachweis {
  position: absolute;
  right: 0.4rem;
  bottom: 0.4rem;
  z-index: 2;
  margin: 0;
  max-inline-size: min(18rem, 80%);
}

.bild-nachweis > summary {
  list-style: none;
  cursor: pointer;
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  background: color-mix(in srgb, var(--color-paper, #fff) 80%, transparent);
  color: var(--color-ink, #231f20);
  font: 700 0.85rem / 1 var(--font-sans, system-ui, sans-serif);
  border-radius: 0;
}

.bild-nachweis > summary::-webkit-details-marker {
  display: none;
}

.bild-nachweis > summary:focus-visible {
  outline: 2px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}

.bild-nachweis[open] > summary {
  position: absolute;
  right: 0;
  top: 0;
}

.bild-nachweis__panel {
  margin: 0;
  padding: 0.35rem 1.75rem 0.35rem 0.5rem;
  background: color-mix(in srgb, var(--color-paper, #fff) 80%, transparent);
  color: var(--color-ink, #231f20);
  font-size: 0.75rem;
  line-height: 1.3;
}

.bild-nachweis__panel p {
  margin: 0;
}

.bild-nachweis__panel a {
  color: inherit;
}
```

On all three detail pages: import `BildNachweis.astro`. Replace the `image.kind === "url"` `<img>` with:

```astro
<div class="detail-hero__media">
  <img class="detail-hero__bild …" src={detailModel.image.src} alt={detailModel.image.alt} />
  <BildNachweis nachweis={detailModel.imageNachweis} pageUrl={Astro.url.href} />
</div>
```

Keep existing extra classes (`treffpunkt__bild`, `aktivitaet__bild`). Tint branch stays unwrapped. Pass `detailModel.imageNachweis` which is `null` on tint/none and on Ressource today.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/eintrags-karte.test.ts test/detail.test.ts test/bild-nachweis.test.ts test/theme-image.test.ts test/reference-layout.test.ts`

Expected: PASS. Then `cd core/web && npm run lint && npm run typecheck`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/BildNachweis.astro core/web/src/styles/liste.css \
  core/web/src/pages/de/treffpunkt/[slug].astro \
  core/web/src/pages/de/aktivitaet/[slug].astro \
  core/web/src/pages/de/ressource/[slug].astro \
  core/web/test/eintrags-karte.test.ts
git commit -m "$(cat <<'EOF'
Put a compact Bildnachweis on detail-hero photos.

EOF
)"
```

After merge (not this plan): re-run ingest for sources that publish photos (`stadt-zuerich-park`, `stadt-zuerich-spielplaetze`, `stadt-zuerich-quartiertreff`, `stadt-zuerich-jugendtreff`, `gz-zh-standorte`, `gz-zh`, `qv5`, `stadt-zuerich-veranstaltungen`, `punto-de-encuentro`, plus any other `http_images` / `zip_images` / `static_image` Quelle) so live JSON gains `bild_lizenz` / `bild_urheber`.
