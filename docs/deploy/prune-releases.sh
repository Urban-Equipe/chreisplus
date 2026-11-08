#!/usr/bin/env bash
# shortcut: keep one previous release for rollback; delete it too if a single tree must fit
set -euo pipefail

prune_releases() {
  local live previous root dir resolved
  live=$(readlink -f "$1")
  previous=""
  if [ -n "${2:-}" ] && [ -d "$2" ]; then
    previous=$(readlink -f "$2")
  fi
  root=$(dirname "$live")
  case $root in
    */releases) ;;
    *) echo "prune_releases: refusing to delete under $root" >&2; return 1 ;;
  esac
  for dir in "$root"/*/; do
    [ -d "$dir" ] || continue
    dir=${dir%/}
    resolved=$(readlink -f "$dir")
    case $resolved in
      "$root"/*) ;;
      *) continue ;;
    esac
    [ "$resolved" = "$live" ] && continue
    [ -n "$previous" ] && [ "$resolved" = "$previous" ] && continue
    rm -rf -- "$dir"
  done
}

if [ "${1:-}" = "--check" ]; then
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  mkdir -p "$tmp/releases/old" "$tmp/releases/prev" "$tmp/releases/live" "$tmp/releases/failed"
  prune_releases "$tmp/releases/live" "$tmp/releases/prev"
  [ -d "$tmp/releases/live" ] && [ -d "$tmp/releases/prev" ]
  [ ! -e "$tmp/releases/old" ] && [ ! -e "$tmp/releases/failed" ]
  mkdir -p "$tmp/notreleases/x"
  if prune_releases "$tmp/notreleases/x"; then
    echo "expected refuse" >&2
    exit 1
  fi
  [ -d "$tmp/notreleases/x" ]
  exit 0
fi

[ $# -ge 1 ] || { echo "usage: prune-releases.sh LIVE [PREVIOUS]" >&2; exit 2; }
prune_releases "$@"
