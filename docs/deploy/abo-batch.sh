#!/usr/bin/env bash
# Daily Abo digest + bounce processing. Run only after node.env is complete,
# after the daily harvest has activated a fresh current/ snapshot.
#
# On any failure (exit != 0) this mails PIPELINE_ALERT_EMAIL (see
# pipeline-alert.sh) with the batch's one-line JSON summary. The summary never
# contains secrets.
#
# ABO_BATCH_ALERT_TEST=1 sends a test alert and exits without running the batch.
set -euo pipefail

NODE_ENV_FILE=/srv/chreisplus/node.env
CONTAINER=chreisplus-node
WEB_DIR=/srv/chreisplus/current/core/web
# shellcheck source=pipeline-alert.sh
source /srv/chreisplus/pipeline-alert.sh

if [[ "${ABO_BATCH_ALERT_TEST:-}" == "1" ]]; then
  send_alert "Chreis+ Abo-Batch: Testalarm" \
    "Testalarm von abo-batch.sh auf $(hostname) um $(date -u +%FT%TZ). Kein Handlungsbedarf."
  exit 0
fi

if grep -qE '=FILL_ME[[:space:]]*$' "$NODE_ENV_FILE"; then
  echo "node.env still has placeholders; skipping abo batch" >&2
  send_alert "Chreis+ Abo-Batch nicht gelaufen" \
    "node.env enthält noch Platzhalter (=FILL_ME). Der Abo-Batch wurde übersprungen, es gingen keine Digests raus." || true
  exit 1
fi

# Digests use bounce+<tag>@ as envelope sender. Infomaniak accepts that only
# when SMTP logs in as the bounce mailbox itself ("550 5.7.1 Sender mismatch"
# otherwise), so the batch reuses the bounce mailbox login (IMAP_USER/IMAP_PASS)
# for SMTP. Other site mail keeps SMTP_USER.
set +e
output="$(
  docker exec \
    -w "$WEB_DIR" \
    "$CONTAINER" \
    sh -c 'SMTP_USER="$IMAP_USER" SMTP_PASS="$IMAP_PASS" exec npm run abo:batch' 2>&1
)"
status=$?
set -e
printf '%s\n' "$output"

if [[ $status -ne 0 ]]; then
  # No JSON line (docker exec or npm failed first) must still send the alert.
  summary="$(printf '%s\n' "$output" | grep -E '^\{' | tail -1 || true)"
  send_alert "Chreis+ Abo-Batch fehlgeschlagen (Exit $status)" \
    "Der tägliche Abo-Batch auf $(hostname) ist um $(date -u +%FT%TZ) fehlgeschlagen (Exit $status).

Zusammenfassung:
${summary:-(keine JSON-Zusammenfassung; letzte Ausgabe siehe unten)}

Letzte Ausgabe:
$(printf '%s\n' "$output" | tail -15)

Log: /srv/chreisplus/logs/daily-harvest.log" || true
fi

exit "$status"
