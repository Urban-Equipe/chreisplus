#!/usr/bin/env bash
# Daily harvest and Abo batch on one schedule (cron, 03:00 UTC).
# Harvest is chreisplus run without --force (due sources only), then the
# staged build and symlink, then the digest batch on the activated snapshot.
# stage-release.sh without HARVEST_DUE_ONLY remains the manual deploy (--force).
#
# Any failure mails PIPELINE_ALERT_EMAIL (see pipeline-alert.sh): a run that
# finds the previous one still holding the lock, and a failed harvest or build.
# Without the alert a failed step stops the run silently: no site update and no
# Abo digests that day. abo-batch.sh alerts on its own failures.
set -euo pipefail

ROOT=/srv/chreisplus
# shellcheck source=pipeline-alert.sh
source "$ROOT/pipeline-alert.sh"

exec 9>"$ROOT/daily-harvest.lock"
if ! flock -n 9; then
  echo "daily harvest already running" >&2
  send_alert "Chreis+ Tageslauf übersprungen" \
    "Der tägliche Lauf auf $(hostname) um $(date -u +%FT%TZ) wurde übersprungen: der vorherige Lauf hält noch die Sperre ($ROOT/daily-harvest.lock). Er hängt vermutlich. Heute gibt es weder Website-Update noch Abo-Digests.

Laufende Prozesse prüfen: pgrep -af 'stage-release|chreisplus run|astro'" || true
  exit 1
fi

export HARVEST_DUE_ONLY=1
run_log="$(mktemp)"
trap 'rm -f "$run_log"' EXIT

set +e
"$ROOT/stage-release.sh" 2>&1 | tee "$run_log"
status=${PIPESTATUS[0]}
set -e

if [[ $status -ne 0 ]]; then
  send_alert "Chreis+ Tageslauf fehlgeschlagen (Exit $status)" \
    "Ernte oder Build des täglichen Laufs auf $(hostname) sind um $(date -u +%FT%TZ) fehlgeschlagen (Exit $status).

Die Website zeigt weiter den letzten erfolgreichen Stand, und der Abo-Batch ist heute nicht gelaufen.

Letzte Ausgabe:
$(alert_log_tail "$run_log" 40)

Log: $ROOT/logs/daily-harvest.log" || true
  exit "$status"
fi

"$ROOT/abo-batch.sh"
