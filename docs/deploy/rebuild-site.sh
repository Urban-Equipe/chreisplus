#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
SOURCE=/srv/chreisplus-source
CURRENT=/var/www/chreisplus/current
LOCK=/var/www/chreisplus/rebuild-site.lock
FLAG=/var/www/chreisplus/rebuild-site.again

mkdir -p /var/www/chreisplus
exec 9>"$LOCK"
if ! flock -n 9; then
  echo 1 > "$FLAG"
  flock 9
  if [[ ! -f "$FLAG" ]]; then
    exit 0
  fi
fi

rebuild_once() {
  local STAMP STAGED PREVIOUS
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  STAGED=/var/www/chreisplus/releases/$STAMP
  # Partial tree is not current yet: drop it. After ln -sfn, keep it.
  trap 'if [ -n "${STAGED:-}" ] && [ "$(readlink "$CURRENT" 2>/dev/null || true)" != "$STAGED" ]; then rm -rf "$STAGED"; fi' ERR
  mkdir -p "$STAGED/instance"

  if [ -L "$CURRENT" ] && [ -d "$CURRENT/instance" ]; then
    rsync -a --delete "$CURRENT/instance/" "$STAGED/instance/"
  else
    echo "rebuild-site.sh requires an active current/ instance" >&2
    exit 1
  fi

  rm -f "$STAGED/instance/state/build-meta.json"
  rsync -a "$SOURCE/core/" "$STAGED/core/"

  : "${PB_API_TOKEN:?rebuild-site.sh requires PB_API_TOKEN; refusing to rebuild from YAML aktiv}"
  export PB_API_TOKEN
  export PB_URL="${PB_HOST_URL:-http://127.0.0.1:8090}"
  uv run --project "$STAGED/core" chreisplus quellen-aktiv --instance "$STAGED/instance"

  cd "$STAGED/core/web"
  npm ci
  BUILD_STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
  CHREISPLUS_INSTANCE="$STAGED/instance" \
  CHREISPLUS_SCHEMAS="$STAGED/core/web/dist/schemas" \
  CHREISPLUS_BASE=/ \
  CHREISPLUS_SITE=https://example.org \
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
}

while true; do
  rm -f "$FLAG"
  rebuild_once
  if [[ -f "$FLAG" ]]; then
    continue
  fi
  break
done
