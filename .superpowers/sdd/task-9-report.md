# Task 9 Report — Caddy, Deployment README, Acceptance Tests

## Status

Implemented, verified, committed, and self-reviewed on
`feature/block3-erfassung`.

## Commit

- `f6a76fa docs(deploy): proxy PocketBase and meldung relay; update form acceptance tests`

## Delivered

- Added Caddy routes for `/pb/*` to PocketBase and both relay URL variants to
  the Astro Node process while retaining the existing static-first filter
  mounts.
- Locked PocketBase to the strip-prefix variant:
  `handle_path /pb/* { reverse_proxy localhost:8090 }`.
- Documented the decision from Caddy/PocketBase subpath guidance and the direct
  `/_/` and `/api/...` paths in `core/pocketbase/README.md`; public paths remain
  `/pb/_/` and `/pb/api/...`.
- Expanded the root deployment README with PocketBase, relay, complete
  server-side environment variables, secret handling, and
  `form-action 'self'`.
- Fixed the Task 6 README minor by documenting the canonical trailing-slash
  relay path `/de/meldung/senden/`.
- Updated build acceptance coverage for the real correction form, removed
  placeholder, category radios, footer link, at least two detail forms, three
  static Meldung pages, and their sitemap locations.

## TDD / Failure Evidence

Initial targeted run failed at the stale assertion expecting
`Das Formular ist noch nicht verfügbar.`. After updating the acceptance test,
the targeted build test passed. The first full suite then exposed the stale
exact sitemap list in `detail.test.ts`; adding the three Block 3 locations made
that focused test and the full suite pass.

## Verification

- `cd core/web && npm test -- test/build-diagnosis.test.ts` — passed: 1 test.
- `cd core/web && npm test -- test/detail.test.ts` — passed: 27 tests.
- `cd core/web && npm test` — passed: 26 files / 197 tests; 1 file / 1 test
  skipped.
- `uv run --project core pytest core/tests/store/test_canonical.py core/tests/test_e2e_beispiel_stadt.py::test_manuell_bearbeitet_file_unchanged_when_fixture_changes -q`
  — passed: 7 tests.
- IDE lint diagnostics for both edited TypeScript tests — clean.
- `git diff --check` and committed `git show --check` — clean.

## Self-review

No correctness findings. The Caddy handlers precede the fallback static handler,
the relay matcher accepts only the slash/no-slash endpoint variants, and no
unrelated tracked changes were included.

## Concerns

- No live Caddy/PocketBase smoke was possible because neither local executable
  is present. The strip-prefix choice is based on PocketBase's documented
  subpath rewrite behavior and the repository's direct-path smoke notes.
- npm prints the existing `Unknown env config "devdir"` warning; it did not
  affect test results.

## Important finding follow-up — 2026-09-07

- Downloaded PocketBase v0.40.2 to a temporary directory and served it on
  `127.0.0.1:18090`; neither the binary nor `pb_data/` is in the repository.
- Compared tiny Node reverse proxies for `/pb/`: strip-prefix returned HTTP 200
  for `/pb/_/` and `/pb/api/health`; no-strip returned HTTP 404 for both.
- The Admin HTML used relative asset URLs. Sampled JS and CSS below
  `/pb/_/libs/` and `/pb/_/assets/` all returned HTTP 200 through strip-prefix.
- Kept `handle_path /pb/*` in the Caddy example and added the local runtime
  verification note to the root README.
- Strengthened `build-diagnosis.test.ts` to require `type="radio"` with
  `name="kategorie"` and to require the Quellenhinweis link inside `<footer>`.
- `cd core/web && npm test -- test/build-diagnosis.test.ts` passed:
  1 test file, 1 test.
