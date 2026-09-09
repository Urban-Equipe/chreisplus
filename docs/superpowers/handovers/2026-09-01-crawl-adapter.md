# Handover — Crawl-Adapter (Block 1 follow-up)

**Modellklasse:** Frontier (extern) für die Entscheidung und die Spec in §0 — die anschliessende Implementierung gehört in eine neue Session auf einem Cursor-Modell. Siehe [`AGENTS.md`](../../../AGENTS.md).


Paste this into a **new** Cursor chat on repo `Urban-Equipe/chreisplus`, branch `main`. Invoke Superpowers (brainstorm → spec → plan) before writing code. This is **not** a Block 2 package: it completes a Block 1 stub. Do not touch `core/web/` in this slice.

**Read §0 first. This slice may correctly end with "do not build it yet".**

---

You are continuing **chreisplus** (Urban Equipe): a directory of socio-cultural places and activities in Zürich. Not Decidim, not n8n, no user accounts, no comments, no cookies.

## Who / repo

- GitHub: `https://github.com/Urban-Equipe/chreisplus` (private). Work on a **feature branch**.
- Python only at `core/pyproject.toml`. CLI: `uv run --project core chreisplus`.
- **Deployment target: own server (Infomaniak Public Cloud) behind Caddy.** Not GitHub Pages / Netlify / Vercel. See root `README.md` → Deployment.
- Authoritative product docs (Notion):
  - [Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Architektur → Datenteil → Entscheid: Quellregister statt Orchestrator*, subsection `#### Crawling`
  - [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403)
  - [Recon Promp](https://app.notion.com/p/38f6f6354c4d80ff8f25db32389e1b71) — produces the per-source config this adapter consumes
- Block 1 spec (implemented): `docs/superpowers/specs/2026-08-28-block1-pipeline-scaffold-design.md`

Where this handover and the concept disagree on *meaning*, the concept wins. Where they disagree on *field names or types*, the Feldreferenz wins. Block 1 narrowings hold except where §4 deliberately reopens the register schema.

---

## 0. First question: does this need building at all?

The concept defers the crawling decision on purpose:

> Nur der Adapter `crawl` benötigt überhaupt eine Crawling-Lösung und KI. Wie viele Quellen das betrifft, entscheidet das **Quellinventar**, das der Umsetzung vorangeht.

**Do not skip this.** Establish from the Quellinventar how many real Zürich sources actually fall through to `crawl` after `ics`, `rss`, `jsonld` and `rest` have taken what they can.

| Sources needing `crawl` | Recommended outcome |
|---|---|
| 0–3 | **Do not build it for the MVP.** Use `adapter: manuell` with a quarterly manual refresh. Keep the stub. Revisit at MMP. |
| 4–10 | Build it, HTTP-only, as specified below. |
| > 10 | Build it, and re-check the inventory — that many unstructured sources suggests the earlier adapters are underused. |

If the answer is 0–3, the correct deliverable of this session is a short decision note in `docs/superpowers/specs/`, not code. Say so and stop.

---

## 1. The contract is already fixed

```python
def fetch(source: Source, fixtures_dir: Path) -> list[dict]: ...
```

Registered in `core/src/chreisplus/adapters/registry.py`. Current stub: `core/src/chreisplus/adapters/crawl.py` raises `NotImplementedError`.

**The adapter returns raw records, not canonical entities.** Mapping, geocoding, category assignment, dedup and validation all happen downstream, exactly as for `ics` / `rss` / `jsonld` / `rest`. The adapter's job ends at "a list of dicts whose keys the source's `mapping:` block refers to".

Do not let it reach into the canonical model. Do not let it write files. Do not let it call translation or classification.

## 2. What is generic (most of it)

Fetching, HTTP vs browser mode, `robots.txt`, rate limiting, retries, caching of fetched bytes, pagination and lazy-load, error reporting, and the extraction call. Identical for every crawled site. This is the adapter.

## 3. What is per-source configuration (not code)

`listing_url`, pagination pattern, `item_selector` (which container is **one** entry), optional per-field selectors, HTTP or browser mode, and which fields are left to the LLM. This is precisely the Recon-Prompt's output. Feed it in; do not invent a second config dialect.

**Two extraction paths, in this order:**

1. **Selector-based** — deterministic, free. Preferred wherever the Recon found a reliable selector.
2. **LLM-based** — only for the genuinely unstructured remainder.

**The LLM never sees the whole page.** It sees one item's HTML/text, already isolated by `item_selector`.

## 4. Register schema — the one deliberate Block 1 reopening

`Source` (`core/src/chreisplus/register/models.py`) has no place for selectors. Proposal to confirm in brainstorming:

- `item_selector: str` — required when `adapter: crawl`
- `modus: "http" | "browser"` — default `http`
- `pagination: dict | None`
- `mapping` values reused as **CSS selectors** for crawl sources — one field, adapter-specific dialect. Confirm this rather than adding a parallel `selectors:` block.

Whatever is chosen: the register YAML schema and its validation are updated in the same slice, and `core/beispiel-stadt` gains a crawl source so the example instance exercises it.

## 5. Determinism — the trap

LLM extraction is non-deterministic. Unmitigated, every run rewrites descriptions slightly, every entity file goes dirty daily, and the acceptance criterion *"two consecutive runs with unchanged sources produce an empty diff"* dies — for exactly the sources that need it most.

**Cache key is the hash of the extracted item HTML, not the page URL.** Unchanged item → cache hit → byte-identical output, no LLM call. Plus temperature 0 and structured output against the JSON Schema. Cache lives under `state/cache/` like the other caches.

## 6. HTTP hardening is shared, not private to crawl

`core/src/chreisplus/adapters/files.py` offers `read_payload` with `file:` and a bare `urlopen`. No `robots.txt`, no rate limit, no retries, no conditional GET, no caching.

Every adapter needs those once sources move from `file:` fixtures to live URLs. **Crawl is the forcing function — build the hardening into the shared HTTP layer, not inside `crawl.py`.** If it lands in `crawl.py`, the other four adapters never get it.

## 7. The escape hatch, and its guardrail

For sites that neither selectors nor LLM handle, a per-source Python module implementing the same `fetch` signature is permitted — as a **documented exception**.

**Rule: more than two or three of these means the adapter is wrong, not the sites.** The count belongs in the Laufbericht so it stays visible.

## 8. Monitoring

Crawled sources break silently when a layout changes. If a crawl source's item count deviates by more than ~50 % from the previous run: emit a **warning**, keep the existing entries, do not delete them.

## 9. Explicitly not in this slice

- Choosing or installing a hosted crawling product (Firecrawl, Crawl4AI). A plain `httpx` + `selectolax`/`lxml` path is likely enough.
- Browser mode, **unless** the inventory proves a source needs it. It pulls in Playwright — do not add that dependency speculatively.
- Anything in `core/web/` (Blocks 2.x).
- Live `instance-zuerich/` sources. Prove on `core/beispiel-stadt` with **saved HTML fixtures** under `core/fixtures/`, referenced by `file:` URLs — the mechanism already exists in `read_payload`.
- Image downloading. Calling the export module.

## 10. Acceptance

1. A crawl source in `core/beispiel-stadt` extracts entries from a **saved HTML fixture**, offline, in CI.
2. Two consecutive runs over unchanged fixtures produce an **empty diff** — including for LLM-extracted fields.
3. With every field covered by a selector, **no LLM call is made at all** (assert on a call counter, not on output).
4. A source whose item count collapses produces a warning in the run report and **loses no existing entries**.
5. `robots.txt` disallow is respected; rate limit and User-Agent are configurable and asserted.
6. The adapter returns raw dicts only — no canonical field names, no file writes.
7. `core/src/chreisplus/` still contains no Zürich-specific strings.

## 11. Process

1. Get the Quellinventar count (§0). If 0–3, write the decision note and stop.
2. Read the concept's Datenteil chapter, the Recon-Prompt, and the Block 1 spec's adapter section.
3. Superpowers **brainstorming** (one question at a time) → **spec** → **plan**. No code before the spec exists.
4. Confirm the §4 register schema change with Lars before implementing — it touches Block 1.

## 12. Open questions for brainstorming (do not guess)

- How many sources actually need `crawl`? (§0 — everything hangs on this)
- `mapping` reused as CSS selectors, or a separate `selectors:` block?
- Which LLM provider, and does it run through the same adapter indirection as the translation step (`translate()`)? Consistency argues yes.
- Where does the LLM extraction schema come from — the entity JSON Schema, or a narrower per-source subset?
- Pagination: follow `rel="next"`, a URL template, or a click loop? Fixture strategy for multi-page sources?
- Failure mode when the LLM returns invalid JSON — retry, skip the item, or fail the source?
- Does the run report distinguish "extracted by selector" from "extracted by LLM"? (Useful: it shows how much the config actually saves.)
