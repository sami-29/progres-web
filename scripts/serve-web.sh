#!/usr/bin/env bash
# Serve the build that `scripts/deploy-web.sh` last switched in. It never builds: a restart takes
# a moment and cannot fail on a build error.
#
#   ./scripts/serve-web.sh
#
# Environment (all optional):
#   DEPLOY_DIR  where deploy-web.sh keeps its releases and the `current` link (default: <repo>/apps/web/.deploy)
#   APP_DIR     serve this build instead of <DEPLOY_DIR>/current (deploy-web.sh validates a release this way)
#   PORT, HOST  where to listen (default 4321 on 127.0.0.1: only the tunnel on this machine reaches it)
#   ORIGIN      the address the browser uses (default https://progres.samibentaleb.com). The proxy
#               refuses a write from any other origin, so it must match exactly: scheme, host and
#               port, no trailing slash. It must be https; the dev-origin mode is never switched on.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEPLOY_DIR="${DEPLOY_DIR:-$ROOT/apps/web/.deploy}"
APP_DIR="${APP_DIR:-$DEPLOY_DIR/current}"
ORIGIN="${ORIGIN:-https://progres.samibentaleb.com}"

case "$ORIGIN" in
  https://*) ;;
  *)
    echo "ORIGIN must start with https://" >&2
    exit 2
    ;;
esac

if [ ! -f "$APP_DIR/server/entry.mjs" ]; then
  echo "no build at $APP_DIR; run scripts/deploy-web.sh first" >&2
  exit 1
fi

exec env -u PROGRES_DEV_ORIGINS \
  PORT="${PORT:-4321}" HOST="${HOST:-127.0.0.1}" PROGRES_WEB_ORIGIN="$ORIGIN" \
  node "$APP_DIR/server/entry.mjs"
