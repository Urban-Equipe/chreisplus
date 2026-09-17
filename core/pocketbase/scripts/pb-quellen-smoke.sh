#!/usr/bin/env bash
# Disposable PocketBase 0.40.2 smoke: superuser can create quellen rows.
# Not part of npm test / pytest. Requires ./pocketbase (see README).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PB="$ROOT/pocketbase"
PB_DATA="$(mktemp -d "${TMPDIR:-/tmp}/pb-quellen-smoke-XXXXXX")"
PB_PID=""
BASE="http://127.0.0.1:8090"
ADMIN_EMAIL="admin@smoke.test"
ADMIN_PASSWORD="smoke-test-password-32chars"
HINWEIS="Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar."

cleanup() {
  if [[ -n "${PB_PID}" ]]; then
    kill "${PB_PID}" 2>/dev/null || true
    wait "${PB_PID}" 2>/dev/null || true
  fi
  rm -rf "${PB_DATA}"
}
trap cleanup EXIT

if [[ ! -x "${PB}" ]]; then
  echo "BLOCKER: missing executable ${PB} (download PocketBase v0.40.2 per README)" >&2
  exit 2
fi

"${PB}" superuser upsert "${ADMIN_EMAIL}" "${ADMIN_PASSWORD}" --dir="${PB_DATA}" >/dev/null
"${PB}" serve \
  --http=127.0.0.1:8090 \
  --dir="${PB_DATA}" \
  --hooksDir="${ROOT}/pb_hooks" \
  --migrationsDir="${ROOT}/pb_migrations" \
  >/dev/null 2>&1 &
PB_PID=$!

for _ in $(seq 1 50); do
  if curl -fsS "${BASE}/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.2
done
if ! curl -fsS "${BASE}/api/health" >/dev/null 2>&1; then
  echo "BLOCKER: PocketBase did not become ready" >&2
  exit 2
fi

python3 - "${BASE}" "${ADMIN_EMAIL}" "${ADMIN_PASSWORD}" "${HINWEIS}" <<'PY'
import json
import sys
import urllib.error
import urllib.request

BASE, ADMIN_EMAIL, ADMIN_PASSWORD, HINWEIS = sys.argv[1:5]


def req(method, path, body=None, token=None):
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    else:
        data = None
    if token:
        headers["Authorization"] = token
    request = urllib.request.Request(
        BASE + path, data=data, headers=headers, method=method
    )
    try:
        with urllib.request.urlopen(request) as response:
            raw = response.read()
            payload = json.loads(raw) if raw else {}
            return response.status, payload
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw.decode(errors="replace")}
        return error.code, payload


def assert_status(label, got, expected):
    if got != expected:
        raise SystemExit(f"FAIL {label}: expected HTTP {expected}, got {got}")


_, auth = req(
    "POST",
    "/api/collections/_superusers/auth-with-password",
    {"identity": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
)
token = auth["token"]

anon_status, _ = req(
    "POST",
    "/api/collections/quellen/records",
    {
        "source_id": "orte",
        "instance": "beispiel-stadt",
        "name": "Test Orte",
        "organisation": "Test Org",
        "aktiv": True,
    },
)
assert_status("anonymous create", anon_status, 403)

status, record = req(
    "POST",
    "/api/collections/quellen/records",
    {
        "source_id": "orte",
        "instance": "beispiel-stadt",
        "name": "Test Orte",
        "organisation": "Test Org",
        "aktiv": True,
    },
    token=token,
)
assert_status("superuser create", status, 200)
if record.get("hinweis") != HINWEIS:
    raise SystemExit(f"FAIL hinweis freeze: {record.get('hinweis')!r}")
if record.get("aktiv") is not True:
    raise SystemExit(f"FAIL aktiv seed: {record.get('aktiv')!r}")

dup_status, dup_body = req(
    "POST",
    "/api/collections/quellen/records",
    {
        "source_id": "orte",
        "instance": "beispiel-stadt",
        "name": "Test Orte",
        "organisation": "Test Org",
        "aktiv": True,
    },
    token=token,
)
assert_status("duplicate create", dup_status, 400)
if dup_body.get("status") != 400:
    raise SystemExit(f"FAIL duplicate payload: {dup_body!r}")

off_status, off_row = req(
    "POST",
    "/api/collections/quellen/records",
    {
        "source_id": "kalender",
        "instance": "beispiel-stadt",
        "name": "Kalender",
        "organisation": "Test Org",
        "aktiv": False,
    },
    token=token,
)
assert_status("aktiv false create", off_status, 200)
if off_row.get("aktiv") is not False:
    raise SystemExit(f"FAIL aktiv false persisted: {off_row.get('aktiv')!r}")

patch_status, patched = req(
    "PATCH",
    f"/api/collections/quellen/records/{off_row['id']}",
    {"name": "Kalender neu"},
    token=token,
)
assert_status("name patch", patch_status, 200)
if patched.get("aktiv") is not False:
    raise SystemExit("FAIL name patch flipped aktiv")
if patched.get("name") != "Kalender neu":
    raise SystemExit(f"FAIL name patch: {patched.get('name')!r}")
if patched.get("hinweis") != HINWEIS:
    raise SystemExit("FAIL update did not freeze hinweis")

listed_status, listed = req(
    "GET",
    "/api/collections/quellen/records?perPage=50",
    token=token,
)
assert_status("admin list", listed_status, 200)
if listed.get("totalItems") != 2:
    raise SystemExit(f"FAIL list count: {listed.get('totalItems')!r}")
print("ok")
PY
