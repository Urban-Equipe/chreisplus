#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
SOURCE=/srv/chreisplus-source
CURRENT=/var/www/chreisplus/current
LOCK=/var/www/chreisplus/rebuild-site.lock
# Same lock as rebuild-site.sh: prune must not delete a release still being built.
mkdir -p /var/www/chreisplus
exec 9>"$LOCK"
flock 9
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
STAGED=/var/www/chreisplus/releases/$STAMP
if [ -e "$STAGED" ]; then
  echo "stage-release.sh: $STAGED already exists" >&2
  exit 1
fi
# Partial tree is not current yet: drop it. After ln -sfn, keep it.
trap 'if [ -n "${STAGED:-}" ] && [ "$(readlink "$CURRENT" 2>/dev/null || true)" != "$STAGED" ]; then rm -rf "$STAGED"; fi' ERR
mkdir -p "$STAGED/instance"

if [ -L "$CURRENT" ] && [ -d "$CURRENT/instance" ]; then
  rsync -a --delete "$CURRENT/instance/" "$STAGED/instance/"
else
  # First deploy: complete prior instance snapshot when historical data exists —
  # data/ entity JSON (first_seen preserved), kategorien.yml, quellen/, geo/, state/.
  # For a truly new site: complete source/config seed required to build.
  # Probe: seed from the Zürich checkout when instance-seed is missing.
  if [ -d /var/www/chreisplus/instance-seed ]; then
    rsync -a /var/www/chreisplus/instance-seed/ "$STAGED/instance/"
  else
    rsync -a "$SOURCE/instance-zuerich/" "$STAGED/instance/"
  fi
fi

rm -f "$STAGED/instance/state/build-meta.json"

# Overlay source YAML from the checkout so new copy and adapters go live
# without wiping instance data/ or first_seen. No --delete: keep extra live files.
rsync -a "$SOURCE/instance-zuerich/quellen/" "$STAGED/instance/quellen/"
if [ -f "$SOURCE/instance-zuerich/hervorhebung.yml" ]; then
  rsync -a "$SOURCE/instance-zuerich/hervorhebung.yml" "$STAGED/instance/hervorhebung.yml"
fi
if [ -f "$SOURCE/instance-zuerich/start.yml" ]; then
  rsync -a "$SOURCE/instance-zuerich/start.yml" "$STAGED/instance/start.yml"
fi
if [ -f "$SOURCE/instance-zuerich/theme.yml" ]; then
  rsync -a "$SOURCE/instance-zuerich/theme.yml" "$STAGED/instance/theme.yml"
fi
if [ -d "$SOURCE/instance-zuerich/theme/" ]; then
  rsync -a "$SOURCE/instance-zuerich/theme/" "$STAGED/instance/theme/"
fi

rsync -a "$SOURCE/core/" "$STAGED/core/"   # includes core/web/src/scripts/validate-build-meta.mjs

# Host harvest talks to PocketBase on loopback. Node-in-Compose may use a
# Docker DNS name in PB_URL; do not inherit that into this script.
: "${PB_API_TOKEN:?stage-release.sh requires PB_API_TOKEN; refusing to fail-open on YAML aktiv}"
export PB_API_TOKEN
export PB_URL="${PB_HOST_URL:-http://127.0.0.1:8090}"
# Health-fail mail reads SMTP_* and CHREISPLUS_SITE from this process.
# Export them here (or in the timer); do not source Node's env file.
: "${SMTP_HOST:?stage-release.sh requires SMTP_HOST for harvest alerts}"
: "${SMTP_PORT:?stage-release.sh requires SMTP_PORT for harvest alerts}"
: "${SMTP_USER:?stage-release.sh requires SMTP_USER for harvest alerts}"
: "${SMTP_PASS:?stage-release.sh requires SMTP_PASS for harvest alerts}"
: "${SMTP_FROM:?stage-release.sh requires SMTP_FROM for harvest alerts}"
export CHREISPLUS_SITE="${CHREISPLUS_SITE:-https://example.org}"
# Same default as pipeline-alert.sh, so harvest and pipeline alerts reach one
# mailbox. Without it the harvest falls back to its own DEFAULT_ALERT_EMAIL.
export PIPELINE_ALERT_EMAIL="${PIPELINE_ALERT_EMAIL:-info@chreis.plus}"

# Default deploy crawls every source (--force). HARVEST_DUE_ONLY=1 is the daily
# schedule (daily-harvest.sh): chreisplus run without --force, due sources only.
HARVEST_ARGS=(--force)
if [ "${HARVEST_DUE_ONLY:-}" = "1" ]; then
  HARVEST_ARGS=()
fi
uv run --project "$STAGED/core" chreisplus run --instance "$STAGED/instance" "${HARVEST_ARGS[@]}"

cd "$STAGED/core/web"
npm ci                                    # all deps incl. pagefind devDependency for build
BUILD_STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
CHREISPLUS_INSTANCE="$STAGED/instance" \
CHREISPLUS_SCHEMAS="$STAGED/core/web/dist/schemas" \
CHREISPLUS_BASE=/ \
CHREISPLUS_SITE="$CHREISPLUS_SITE" \
  npm run build
BUILD_META_PATH="$STAGED/instance/state/build-meta.json"
BUILD_STARTED_AT="$BUILD_STARTED_AT" BUILD_META_PATH="$BUILD_META_PATH" \
  node src/scripts/validate-build-meta.mjs
npm prune --omit=dev
test -x node_modules/.bin/tsx
test -s dist/client/karte/basemap.pmtiles

PREVIOUS=""
if [ -d "$CURRENT" ]; then
  PREVIOUS=$(readlink -f "$CURRENT")
fi
ln -sfn "$STAGED" "$CURRENT"
systemctl reload-or-restart chreisplus-node.service
bash "$SCRIPT_DIR/prune-releases.sh" "$STAGED" "$PREVIOUS"
