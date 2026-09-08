#!/usr/bin/env bash
# Disposable PocketBase 0.40.2 integration smoke for abos migrations/hooks.
# Not part of the ordinary vitest suite — run manually or from Task 12 QA.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PB="$ROOT/pocketbase"
PB_DATA="$(mktemp -d "${TMPDIR:-/tmp}/pb-abos-smoke-XXXXXX")"
PB_PID=""
BASE="http://127.0.0.1:8090"
ADMIN_EMAIL="admin@smoke.test"
ADMIN_PASSWORD="smoke-test-password-32chars"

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

python3 - "${BASE}" "${ADMIN_EMAIL}" "${ADMIN_PASSWORD}" <<'PY'
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE, ADMIN_EMAIL, ADMIN_PASSWORD = sys.argv[1:4]
PB_STORED = re.compile(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z$")


def req(method, path, body=None, token=None):
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    else:
        data = None
    if token:
        headers["Authorization"] = token
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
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


def lease(action, record_id, worker_token, token):
    status, body = req(
        "POST",
        f"/api/chreisplus/abos/{record_id}/lease",
        {"action": action, "token": worker_token},
        token=token,
    )
    assert_status(f"lease {action}", status, 200)
    return body


def bounce(record_id, delivery_key, token):
    status, body = req(
        "POST",
        f"/api/chreisplus/abos/{record_id}/bounce",
        {"delivery_key": delivery_key},
        token=token,
    )
    assert_status("bounce apply", status, 200)
    return body


def bounce_reset(record_id, now_iso, token):
    status, body = req(
        "POST",
        f"/api/chreisplus/abos/{record_id}/bounce-reset",
        {"now": now_iso},
        token=token,
    )
    assert_status("bounce reset", status, 200)
    return body


_, auth = req(
    "POST",
    "/api/collections/_superusers/auth-with-password",
    {"identity": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
)
token = auth["token"]

create_body = {
    "email": " pending@smoke.test ",
    "filter_pfad": "/aktivitaet/kategorie/food/",
    "filter_version": 1,
    "frequenz": "woechentlich",
    "hard_bounces": 0,
}

status, body = req(
    "POST",
    "/api/collections/abos/records",
    create_body,
    token=None,
)
assert_status("anonymous create", status, 403)

status, record = req("POST", "/api/collections/abos/records", create_body, token=token)
assert_status("authenticated create", status, 200)
record_id = record["id"]

for field in ("created", "updated"):
    value = record.get(field)
    if not isinstance(value, str) or not PB_STORED.match(value):
        raise SystemExit(f"FAIL create JSON missing canonical {field}: {value!r}")

if record.get("email") != "pending@smoke.test":
    raise SystemExit(f"FAIL email normalization: {record.get('email')!r}")

pending_filter = 'bestaetigt_am = null && created < "2026-09-09 07:00:00.000Z"'
status, body = req(
    "GET",
    "/api/collections/abos/records?"
    + urllib.parse.urlencode({"filter": pending_filter, "sort": "created,id"}),
    token=token,
)
assert_status("pending filter + sort=created,id", status, 200)
if body.get("totalItems", 0) < 1:
    raise SystemExit("FAIL pending filter returned no rows")

due_filter = 'bestaetigt_am != null && naechster_lauf_am <= "2026-09-09 07:00:00.000Z"'
status, _ = req(
    "GET",
    "/api/collections/abos/records?" + urllib.parse.urlencode({"filter": due_filter}),
    token=token,
)
assert_status("due filter", status, 200)

status_before, before = req("GET", f"/api/collections/abos/records/{record_id}", token=token)
assert_status("pre-confirm read", status_before, 200)
_, before_again = req("GET", f"/api/collections/abos/records/{record_id}", token=token)
if before != before_again:
    raise SystemExit("FAIL confirmation GET mutated record")

confirm_body = {
    "bestaetigt_am": "2026-09-08 07:00:00.000Z",
    "letzte_pruefung_am": "2026-09-08 07:00:00.000Z",
    "naechster_lauf_am": "2026-09-15 07:00:00.000Z",
}
status, confirm = req(
    "POST",
    f"/api/chreisplus/abos/{record_id}/confirm",
    confirm_body,
    token=token,
)
assert_status("confirm hook", status, 200)
if not confirm.get("activated"):
    raise SystemExit(f"FAIL confirm hook did not activate: {confirm!r}")

# Lease lifecycle: acquire, wrong-token renew/release denial, valid renew/release, reacquire, stale recovery
worker_a = "worker-smoke-a"
worker_b = "worker-smoke-b"

acquired = lease("acquire", record_id, worker_a, token)
if not acquired.get("acquired"):
    raise SystemExit(f"FAIL lease acquire: {acquired!r}")

denied_acquire = lease("acquire", record_id, worker_b, token)
if denied_acquire.get("acquired"):
    raise SystemExit(
        f"FAIL concurrent acquire should be denied while worker A holds lease: {denied_acquire!r}"
    )

denied_renew = lease("renew", record_id, "wrong-token", token)
if denied_renew.get("renewed"):
    raise SystemExit(f"FAIL wrong-token renew should be denied: {denied_renew!r}")

renewed = lease("renew", record_id, worker_a, token)
if not renewed.get("renewed"):
    raise SystemExit(f"FAIL valid renew: {renewed!r}")

denied_release = lease("release", record_id, "wrong-token", token)
if denied_release.get("released"):
    raise SystemExit(f"FAIL wrong-token release should be denied: {denied_release!r}")

released = lease("release", record_id, worker_a, token)
if not released.get("released"):
    raise SystemExit(f"FAIL valid release: {released!r}")

reacquired = lease("acquire", record_id, worker_b, token)
if not reacquired.get("acquired"):
    raise SystemExit(f"FAIL reacquire after release: {reacquired!r}")

lease("release", record_id, worker_b, token)

status, _ = req(
    "PATCH",
    f"/api/collections/abos/records/{record_id}",
    {
        "versand_lease_token": "stale-worker",
        "versand_lease_bis": "2020-01-01 00:00:00.000Z",
    },
    token=token,
)
assert_status("stale lease seed", status, 200)

stale_recovered = lease("acquire", record_id, worker_a, token)
if not stale_recovered.get("acquired"):
    raise SystemExit(f"FAIL stale lease recovery: {stale_recovered!r}")

lease("release", record_id, worker_a, token)

# Bounce apply: mismatch, increment, duplicate, grace reset, third-match deletion
delivery_key = "compact-delivery-key-1"
status, _ = req(
    "PATCH",
    f"/api/collections/abos/records/{record_id}",
    {
        "letzter_versand_schluessel": delivery_key,
        "letzter_versand_am": "2026-09-01 07:00:00.000Z",
        "hard_bounces": 0,
    },
    token=token,
)
assert_status("seed delivery key", status, 200)

mismatch = bounce(record_id, "wrong-key", token)
if mismatch.get("action") != "rejected":
    raise SystemExit(f"FAIL bounce mismatch: {mismatch!r}")

first = bounce(record_id, delivery_key, token)
if first.get("action") != "incremented":
    raise SystemExit(f"FAIL first hard bounce: {first!r}")

duplicate = bounce(record_id, delivery_key, token)
if duplicate.get("action") != "duplicate":
    raise SystemExit(f"FAIL duplicate hard bounce: {duplicate!r}")

status, _ = req(
    "PATCH",
    f"/api/collections/abos/records/{record_id}",
    {
        "hard_bounces": 2,
        "letzter_hard_bounce_schluessel": "other-key",
        "letzter_versand_schluessel": delivery_key,
    },
    token=token,
)
assert_status("seed third-strike bounce", status, 200)

deleted = bounce(record_id, delivery_key, token)
if deleted.get("action") != "deleted_abo":
    raise SystemExit(f"FAIL third consecutive hard bounce deletion: {deleted!r}")

status, _ = req("GET", f"/api/collections/abos/records/{record_id}", token=token)
assert_status("after bounce deletion", status, 404)

# Grace reset on a fresh confirmed record
status, bounce_record = req("POST", "/api/collections/abos/records", create_body, token=token)
assert_status("bounce grace create", status, 200)
grace_id = bounce_record["id"]
status, _ = req(
    "POST",
    f"/api/chreisplus/abos/{grace_id}/confirm",
    confirm_body,
    token=token,
)
assert_status("bounce grace confirm", status, 200)

status, _ = req(
    "PATCH",
    f"/api/collections/abos/records/{grace_id}",
    {
        "hard_bounces": 1,
        "letzter_versand_schluessel": delivery_key,
        "letzter_hard_bounce_schluessel": "old-hard-key",
        "letzter_versand_am": "2026-09-01 07:00:00.000Z",
    },
    token=token,
)
assert_status("seed grace bounce streak", status, 200)

no_reset = bounce_reset(grace_id, "2026-09-03 07:00:00.000Z", token)
if no_reset.get("reset"):
    raise SystemExit(f"FAIL grace reset before 4 days: {no_reset!r}")

reset = bounce_reset(grace_id, "2026-09-06 07:00:00.000Z", token)
if not reset.get("reset"):
    raise SystemExit(f"FAIL grace reset after 4 days: {reset!r}")

status, grace_after = req("GET", f"/api/collections/abos/records/{grace_id}", token=token)
assert_status("grace record read", status, 200)
if grace_after.get("hard_bounces") != 0:
    raise SystemExit(f"FAIL grace reset did not clear streak: {grace_after!r}")

status, _ = req("DELETE", f"/api/collections/abos/records/{grace_id}", token=token)
assert_status("grace cleanup delete", status, 204)

print("pb-abos-smoke: all checks passed")
PY
