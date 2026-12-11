#!/usr/bin/env bash
# Checks that the service worker's cache version depends on what the build contains, not on where
# it was built: the same commit is built in two different folders and both must get the same version.
# A version that differs would make every deploy look like an update to a student's installed copy.
#
#   ./scripts/check-sw-version-stable.sh [<git ref>]     # default HEAD
#
# This is a manual check (two installs and two builds, a minute or two), so it is not part of
# `pnpm test`. It builds the committed state of <ref>, never the working tree.
#
# Environment (optional):
#   ADAPTERS  space-separated builds to check: "node" (default) and/or "cloudflare"
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REF="${1:-HEAD}"
ADAPTERS="${ADAPTERS:-node}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/progres-sw-version.XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

SHA="$(git -C "$ROOT" rev-parse --verify "$REF^{commit}")"
echo "checking the service-worker version of ${SHA:0:12} in two folders"

build_in() {
  local dir="$1" adapter="$2"
  mkdir -p "$dir"
  git -C "$ROOT" archive "$SHA" | tar -x -C "$dir"
  (
    cd "$dir"
    pnpm install --frozen-lockfile >"$dir/install.log" 2>&1 || { tail -20 "$dir/install.log" >&2; exit 1; }
    PROGRES_ADAPTER="$adapter" pnpm --filter @progres/web build >"$dir/build.log" 2>&1 || { tail -30 "$dir/build.log" >&2; exit 1; }
  )
}

# The version is the `VERSION` constant in the emitted sw.js (the build writes it last).
version_of() {
  local sw
  sw="$(find "$1/apps/web/dist" -name sw.js -not -path '*/node_modules/*' | head -1)"
  [ -n "$sw" ] || { echo "no sw.js under $1/apps/web/dist" >&2; return 1; }
  sed -n 's/^const VERSION = "\(.*\)";\{0,1\}$/\1/p' "$sw" | head -1
}

status=0
for label in $ADAPTERS; do
  adapter="$label"
  [ "$label" = "cloudflare" ] && adapter=""
  one="$WORK/$label/first/progres-web"
  two="$WORK/$label/second-folder-with-a-longer-name/progres-web"
  build_in "$one" "$adapter"
  build_in "$two" "$adapter"
  v1="$(version_of "$one")"
  v2="$(version_of "$two")"
  if [ -n "$v1" ] && [ "$v1" = "$v2" ]; then
    echo "$label: same version in both folders ($v1)"
  else
    echo "$label: versions differ ('$v1' vs '$v2')" >&2
    status=1
  fi
done
exit "$status"
