#!/usr/bin/env bash
# Daily Abo digest + bounce processing. Run only after node.env is complete,
# after the daily harvest has activated a fresh current/ snapshot.
#
# On any failure (exit != 0) this mails PIPELINE_ALERT_EMAIL, the same address
# as harvest alerts, with the batch's one-line JSON summary. The summary never
# contains secrets.
#
# ABO_BATCH_ALERT_TEST=1 sends a test alert and exits without running the batch.
set -euo pipefail

NODE_ENV_FILE=/srv/chreisplus/node.env
CONTAINER=chreisplus-node
WEB_DIR=/srv/chreisplus/current/core/web
ALERT_TO="${PIPELINE_ALERT_EMAIL:-info@chreis.plus}"

# Mails the alert from inside the Node container with the regular site login
# (SMTP_USER / SMTP_FROM), like confirmation mails. Arguments: subject, body.
send_alert() {
  if ! ALERT_SUBJECT="$1" ALERT_BODY="$2" docker exec -i \
    -e ALERT_TO="$ALERT_TO" -e ALERT_SUBJECT -e ALERT_BODY \
    -w "$WEB_DIR" "$CONTAINER" node --input-type=module - <<'JS'
import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/`);
const nodemailer = require("nodemailer");
const e = process.env;
const transport = nodemailer.createTransport({
  host: e.SMTP_HOST,
  port: Number(e.SMTP_PORT),
  secure: Number(e.SMTP_PORT) === 465,
  requireTLS: Number(e.SMTP_PORT) !== 465,
  auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
});
await transport.sendMail({
  from: e.SMTP_FROM,
  to: e.ALERT_TO,
  subject: e.ALERT_SUBJECT,
  text: e.ALERT_BODY,
});
JS
  then
    echo "abo-batch: could not send alert to $ALERT_TO" >&2
  fi
}

if [[ "${ABO_BATCH_ALERT_TEST:-}" == "1" ]]; then
  send_alert "Chreis+ Abo-Batch: Testalarm" \
    "Testalarm von abo-batch.sh auf $(hostname) um $(date -u +%FT%TZ). Kein Handlungsbedarf."
  exit 0
fi

if grep -qE '=FILL_ME[[:space:]]*$' "$NODE_ENV_FILE"; then
  echo "node.env still has placeholders; skipping abo batch" >&2
  send_alert "Chreis+ Abo-Batch nicht gelaufen" \
    "node.env enthält noch Platzhalter (=FILL_ME). Der Abo-Batch wurde übersprungen, es gingen keine Digests raus."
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
  summary="$(printf '%s\n' "$output" | grep -E '^\{' | tail -1)"
  send_alert "Chreis+ Abo-Batch fehlgeschlagen (Exit $status)" \
    "Der tägliche Abo-Batch auf $(hostname) ist um $(date -u +%FT%TZ) fehlgeschlagen (Exit $status).

Zusammenfassung:
${summary:-(keine JSON-Zusammenfassung; letzte Ausgabe siehe unten)}

Letzte Ausgabe:
$(printf '%s\n' "$output" | tail -15)

Log: /srv/chreisplus/logs/daily-harvest.log"
fi

exit "$status"
