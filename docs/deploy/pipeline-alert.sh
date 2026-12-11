#!/usr/bin/env bash
# Shared failure alert for the daily pipeline scripts (daily-harvest.sh,
# abo-batch.sh). Source it, then call: send_alert "<subject>" "<body>".
#
# Mails PIPELINE_ALERT_EMAIL (default info@chreis.plus, the same default
# stage-release.sh exports for the per-source harvest alerts; set it in the
# cron environment to change both) from inside the Node container with the regular
# site login (SMTP_USER / SMTP_FROM), like confirmation mails. The host has no
# Node. If the container is down, the alert cannot be sent; that is logged.
#
# Run directly with --test to send a test alert:
#   bash /srv/chreisplus/pipeline-alert.sh --test

PIPELINE_ALERT_CONTAINER="${PIPELINE_ALERT_CONTAINER:-chreisplus-node}"
PIPELINE_ALERT_WORKDIR="${PIPELINE_ALERT_WORKDIR:-/srv/chreisplus/current/core/web}"
PIPELINE_ALERT_TO="${PIPELINE_ALERT_EMAIL:-info@chreis.plus}"

send_alert() {
  if ! ALERT_SUBJECT="$1" ALERT_BODY="$2" docker exec -i \
    -e ALERT_TO="$PIPELINE_ALERT_TO" -e ALERT_SUBJECT -e ALERT_BODY \
    -w "$PIPELINE_ALERT_WORKDIR" "$PIPELINE_ALERT_CONTAINER" \
    node --input-type=module - <<'JS'
import { createRequire } from "node:module";
const require = createRequire(`${process.cwd()}/`);
const nodemailer = require("nodemailer");
const e = process.env;
const port = Number(e.SMTP_PORT);
const transport = nodemailer.createTransport({
  host: e.SMTP_HOST,
  port,
  secure: port === 465,
  requireTLS: port !== 465,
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
    echo "pipeline-alert: could not send alert to $PIPELINE_ALERT_TO" >&2
    return 1
  fi
}

# Last lines of a log without the build's long per-page listing.
alert_log_tail() {
  { grep -v -E '^[0-9:]* *[├└]─' "$1" || true; } | tail -"${2:-30}"
}

if [[ "${BASH_SOURCE[0]}" == "$0" && "${1:-}" == "--test" ]]; then
  send_alert "Chreis+ Pipeline: Testalarm" \
    "Testalarm von pipeline-alert.sh auf $(hostname) um $(date -u +%FT%TZ). Kein Handlungsbedarf." \
    && echo "test alert sent to $PIPELINE_ALERT_TO"
fi
