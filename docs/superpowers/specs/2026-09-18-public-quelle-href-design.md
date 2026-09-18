# chreisplus — Public Quelle href

Date: 2026-09-18  
Status: draft for review  
Amends:

- `docs/superpowers/specs/2026-08-29-block2.3-detailseiten-design.md` §3.3 — the **Quelle** `<a href>` is no longer always `source_url`. Link text stays `quelleLinkText` (hostname).
- `docs/superpowers/specs/2026-08-29-block2.2-offene-exporte-design.md` §5.2 — ICS `URL` is no longer always `source_url`. GeoJSON `source_url` is unchanged.
- `docs/superpowers/specs/2026-09-10-card-body-distill-design.md` — card hostname marker-link uses the same public href as detail Quelle. Abo still reads `card.quelleHref` / `quelleText`.
- `docs/superpowers/specs/2026-08-31-gz-zh-quellen-design.md` — GZ Standorte map `weblokalisierung` from the location URL.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/` paths. Proof instance for CI remains **`core/beispiel-stadt`**. Browse and detail stay usable **without JavaScript**.

---

## 1. Goal

A visitor who follows **Quelle** (list/agenda cards, detail pages, Korrekturhinweis, abo digest, ICS `URL:`) lands on a **human webpage** about that entry: the single event or location page when we have it, otherwise the listing or organisation site. They never download a calendar file (`.ics`, `ical.php`, `?ical=`) or open a `file:` fixture URL.

Stored `source_url` stays the feed or catalog URL (`public_url` or adapter `url`). GeoJSON keeps that field as provenance.

Success is the acceptance tests in §8, run offline in CI.

## 2. Non-goals

- Rewriting `source_url` in the Python transform or on stored JSON
- A new persisted field (`quelle_href` or similar)
- Changing GeoJSON properties
- Changing JSON-LD `VirtualLocation` / `weblokalisierung` as a *place* (except Zürich 1 no longer stores an iCal URL there)
- Inventing per-event pages the source does not publish
- Opening Quelle links in a new tab
- Changing `quelleLinkText` (hostname, raw fallback)
- Live HTTP against Clubdesk / WordPress during this slice (ICS `URL` mapping already exists; we only consume it)

## 3. Decisions

| Topic | Choice |
|---|---|
| Where to resolve | Display/export time in `core/web/`, one helper |
| Persist | Do not change pipeline `source_url` |
| GeoJSON | Unchanged `source_url` |
| Link text | Hostname of the **chosen** href |
| Missing public page | Omit the Quelle link and omit ICS `URL:` |
| GZ Aktivitäten | Already map `weblokalisierung: url` (event `data-link`) — no YAML change |
| GZ Standorte | Add `weblokalisierung: url` |
| Zürich 1 | Keep `ical.php` as crawl `url` / `external_id`; stop mapping it to `weblokalisierung` |

## 4. Architecture

```
entity + organisation (via organisation_id / byId)
        │
        ▼
isPublicWebpage(url) ──► publicQuelleHref(entity, byId)
        │
        ├── cardModel.quelleHref / quelleText
        ├── detail Quelle + Korrekturhinweis
        └── ICS VEVENT URL
```

Abo digest already uses `card.quelleHref`; it must not read raw `source_url`.

### 4.1 `isPublicWebpage(url: string): boolean`

Parse with `URL`. Return **false** on throw.

Return **true** only when:

1. Protocol is `http:` or `https:`.
2. Pathname (lowercase) does **not** end with `.ics`.
3. Pathname (lowercase) does **not** contain `ical.php`.
4. Query param `ical` is absent, or is not `1` / `true` (case-insensitive).

`file:`, `javascript:`, `mailto:`, Clubdesk `…/basic.ics`, `?ical=1`, and `/ical.php?id=` all fail.

### 4.2 `publicQuelleHref(entity, byId): string | null`

First match wins:

1. `weblokalisierung` if `isPublicWebpage`
2. `source_url` if `isPublicWebpage` (covers `public_url` and HTML listing URLs; drops `.ics` feeds)
3. Organisation `website` if `organisation_id` resolves and `isPublicWebpage(website)`
4. `null`

`quelleText` is `quelleLinkText(href)` when href is non-null, else `null`.

### 4.3 Call sites

| Surface | Change |
|---|---|
| `cardModel` | `quelleHref` / `quelleText` from `publicQuelleHref` (needs `byId`, already passed) |
| `de/aktivitaet/[slug].astro`, `treffpunkt`, `ressource` | Quelle `<a>` and Korrekturhinweis `sourceUrl` from the helper (or from `detailModel.quelleHref`) — not raw `source_url` |
| `buildCalendarIcs` | `URL:` from `publicQuelleHref`. Pass `byId` of **all** joined entities (or an org map) so fallback 3 works. `buildExports` already has `indexById(entities)`. |
| GeoJSON | No change |

## 5. Source YAML

Instance-only files. Core must not mention Zürich hostnames.

### 5.1 `gz-zh-standorte.yml`

Add `weblokalisierung: url` to `mapping` (selector `url` already exists). The public GZ location page becomes `weblokalisierung`; Quelle uses it.

Update `core/tests/test_zuerich_gz_quellen_load.py` (today asserts the mapping is absent). Mirror the mapping in `core/tests/test_e2e_gz_zh.py` `TREFFPUNKT_QUELLE` so e2e documents carry `weblokalisierung`.

### 5.2 `qv-zuerich1.yml`

The listing has no per-event HTML URL (`a.list-trigger` is `href="#"`; `a.list-ical` is `/ical.php?id=`).

- Keep selector `url: a.list-ical::attr(href)` and `external_id: url`.
- Remove `weblokalisierung: url` from `mapping`.
- Do not invent a per-event page.

Quelle then uses `source_url` (`https://www.zuerich1.ch/agenda`), which is a public listing page. Place HTML must not show `ical.php` as `weblokalisierung`.

Update `core/tests/test_zuerich_qv_zuerich1_quellen_load.py` for the mapping change; crawl fixture still requires `ical.php` on the raw `url` field.

### 5.3 Other Zürich sources (no code unless mapping is wrong)

| Source | Public page already in `weblokalisierung`? |
|---|---|
| `gz-zh` | Yes — event `data-link` |
| `qh6`, `altstadthaus`, `qv-hoengg` | Yes — item `<a href>` |
| `qv4`, `qv5`, `qv-seebach`, `stolze-huesli` | ICS `URL` mapped to `weblokalisierung` |
| `qv-hirslanden`, `qv-schwamendingen` | Default listing URL (no VEVENT URL) |
| `stadt-zuerich-mitwirken` | GraphQL `url` |
| Open-data GeoJSON | No event page; Quelle falls through to catalog `source_url` (`public_url`) |

## 6. Error handling

- Invalid URL strings: `isPublicWebpage` is false; try the next candidate.
- Unresolved `organisation_id`: skip fallback 3.
- All candidates fail: omit Quelle on HTML; omit `URL` on ICS. Do not fail the build.
- Abo: `resolveSourceUrl` still requires a mail-safe href. If `publicQuelleHref` is null, keep today’s throw (`DigestEntityError`) — do not send `file:` or `.ics` as a substitute.

## 7. Isolation

| Unit | Does | Depends on |
|---|---|---|
| `isPublicWebpage` | Calendar/file filter | `URL` |
| `publicQuelleHref` | Ordered candidates | accessors, `resolveRef` |
| `cardModel` / detail / ICS | Consume the href | helper |
| Zürich YAML | Supply event/location pages where the HTML has them | crawl/ICS mapping (unchanged adapters) |

## 8. Testing

Offline, no live network.

**Helper (new web unit tests):**

1. Event page in `weblokalisierung` + `.ics` `source_url` → event page.
2. `weblokalisierung` is `…/ical.php?id=1` + listing `source_url` → listing.
3. `weblokalisierung` is `https://x.example/events/?ical=1` → reject; use next candidate.
4. `source_url` is `file:kalender.ics` + org `website` https → website.
5. `source_url` is CKAN/catalog https, no `weblokalisierung` → catalog.
6. Nothing public → `null`.
7. `quelleLinkText` uses the chosen href’s hostname.

**Cards / detail / abo:** fixtures where Quelle href is the event page, not the feed. Abo digest href equals `card.quelleHref`.

**ICS:** `URL:` is the event page when `weblokalisierung` is public; omitted when only a `.ics` `source_url` exists and org website is absent; uses org website when that is the only public candidate. GeoJSON still contains feed/catalog `source_url`.

**Register / e2e:** GZ Standorte mapping present; Zürich 1 mapping omits `weblokalisierung`; crawl still extracts `ical.php` into raw `url`.

## 9. Out of scope follow-ups

- Fetching live ICS to assert third-party `URL` values (operators can re-run sources after deploy).
- Building a Zürich 1 event permalink if the site later exposes one.
- Showing `kontakt.website` as Quelle for open-data parks (place website stays on the Treffpunkt kontakt block).
