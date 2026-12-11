#!/usr/bin/env bash
# Build the web app into a fresh release, validate it, and only then switch the service to it.
# A failed build or a failed validation leaves the previous release serving.
#
#   ./scripts/deploy-web.sh
#
# Releases live in <DEPLOY_DIR>/releases/<timestamp>; <DEPLOY_DIR>/current is a symlink to the one
# being served. A release is built where it stays (Astro bakes its own paths into the build, and the
# prerender step resolves packages from apps/web/node_modules), so DEPLOY_DIR must sit inside apps/web.
# The built server itself needs no node_modules.
#
# Environment (all optional):
#   DEPLOY_DIR  default <repo>/apps/web/.deploy
#   SERVICE     the systemd user unit to restart (default progres-web)
#   RESTART     1 (default) restarts the service after the switch; 0 only switches the link
#   KEEP        how many releases to keep (default 5, the current one always stays)
#   BUILD_CMD   the build command (default: the node build); it receives PROGRES_OUT_DIR
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-$ROOT/apps/web/.deploy}"
SERVICE="${SERVICE:-progres-web}"
RESTART="${RESTART:-1}"
KEEP="${KEEP:-5}"
ORIGIN_PUBLIC="https://progres.samibentaleb.com"
BUILD_CMD="${BUILD_CMD:-pnpm --filter @progres/web build}"

RELEASE="$DEPLOY_DIR/releases/$(date +%Y%m%d-%H%M%S)-$$"
NEW_LINK="$DEPLOY_DIR/current.new.$$"
SERVER_PID=""
OK=0

cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$NEW_LINK"
  if [ "$OK" != "1" ]; then
    # Never remove the release the service is pointed at, whatever went wrong.
    if [ "$(readlink "$DEPLOY_DIR/current" 2>/dev/null || true)" != "$RELEASE" ]; then
      rm -rf "$RELEASE"
    fi
    echo "deploy failed; the previous build is still serving" >&2
  fi
}
trap cleanup EXIT

fail() {
  echo "validation failed: $*" >&2
  exit 1
}

mkdir -p "$DEPLOY_DIR/releases"

# One deploy at a time: two would race on the switch and on pruning.
exec 9>"$DEPLOY_DIR/.deploy.lock"
flock -n 9 || fail "another deploy is running"

echo "building into $RELEASE"
cd "$ROOT"
PROGRES_ADAPTER=node PROGRES_OUT_DIR="$RELEASE" bash -c "$BUILD_CMD"

[ -f "$RELEASE/server/entry.mjs" ] || fail "no server/entry.mjs in the build"
[ -d "$RELEASE/client" ] || fail "no client directory in the build"

# Start the release on a spare port, through the same script the service runs.
PORT="$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
APP_DIR="$RELEASE" DEPLOY_DIR="$DEPLOY_DIR" PORT="$PORT" HOST=127.0.0.1 ORIGIN="$ORIGIN_PUBLIC" \
  "$ROOT/scripts/serve-web.sh" >"$RELEASE/validate.log" 2>&1 9>&- &
SERVER_PID=$!

BASE="http://127.0.0.1:$PORT"
for _ in $(seq 1 50); do
  kill -0 "$SERVER_PID" 2>/dev/null || fail "the server exited at start (see $RELEASE/validate.log)"
  curl -s -o /dev/null --max-time 2 "$BASE/fr/connexion" && break
  sleep 0.2
done

status() { curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$@" || true; }

[ "$(status "$BASE/fr/connexion")" = "200" ] || fail "/fr/connexion did not return 200"
[ "$(status "$BASE/fr/notes-detail?module=1")" = "200" ] || fail "/fr/notes-detail?module=1 did not return 200"

# The origin policy is checked on the one route the proxy answers itself and never forwards, so a
# deploy never sends a request to MESRS.
write() {
  status -X POST -H "Origin: $1" "$BASE/api/session/logout"
}
[ "$(write https://evil.example.com)" = "403" ] || fail "a write from an unrelated origin was not refused"
[ "$(write "$ORIGIN_PUBLIC")" = "204" ] || fail "a write from $ORIGIN_PUBLIC was not accepted"

kill "$SERVER_PID"
wait "$SERVER_PID" 2>/dev/null || true
SERVER_PID=""
rm -f "$RELEASE/validate.log"

# Switch: build the new link beside the old one, then rename over it (atomic on one filesystem).
ln -sfn "$RELEASE" "$NEW_LINK"
mv -T "$NEW_LINK" "$DEPLOY_DIR/current"
OK=1
echo "switched current -> $RELEASE"

# Keep the newest releases; never remove the one being served.
# shellcheck disable=SC2012
ls -1dt "$DEPLOY_DIR"/releases/*/ | tail -n +"$((KEEP + 1))" | while read -r old; do
  old="${old%/}"
  [ "$old" = "$(readlink "$DEPLOY_DIR/current")" ] || rm -rf "$old"
done

if [ "$RESTART" = "1" ]; then
  echo "restarting $SERVICE"
  systemctl --user restart "$SERVICE"
fi
