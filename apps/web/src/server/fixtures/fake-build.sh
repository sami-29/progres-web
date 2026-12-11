#!/usr/bin/env bash
# A stand-in for the web build: lays out a release the way `astro build` does, without building.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "$PROGRES_OUT_DIR/server" "$PROGRES_OUT_DIR/client"
cp "$here/fake-entry.mjs" "$PROGRES_OUT_DIR/server/entry.mjs"
echo shell > "$PROGRES_OUT_DIR/client/index.html"
