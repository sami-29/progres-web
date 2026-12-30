#!/usr/bin/env bash
# Builds the Android release APK from the Expo project and measures the file the Play download
# ships. This is the install package (download size), not the on-device installed footprint.
#
# Requires: Node/pnpm deps installed, a JDK, and an Android SDK (ANDROID_HOME, default
# ~/Android/Sdk) with the build-tools/platforms/NDK the generated project asks for. The first
# Gradle run may fetch the wrapper distribution and Maven artifacts.
#
# Usage: scripts/measure-android-size.sh [--clean|--universal]
#   --clean      remove apps/mobile/android first and run expo prebuild again
#   --universal  build one APK for all four ABIs (81 MB, not what a phone installs)
# The default is a single arm64-v8a APK, the ABI a current phone installs and the closest APK
# equivalent of the ABI split Play serves from an app bundle.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
mobile="$root/apps/mobile"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if [[ "${1:-}" == "--clean" ]]; then
  rm -rf "$mobile/android"
fi
if [[ ! -d "$mobile/android" ]]; then
  echo "== expo prebuild --platform android"
  (
    cd "$root"
    CI=1 pnpm --filter @progres/mobile exec expo prebuild --platform android --no-install
  )
fi

arch="arm64-v8a"
if [[ "${1:-}" == "--universal" ]]; then
  arch=""
fi
echo "== gradle assembleRelease ${arch:+-PreactNativeArchitectures=$arch} (ANDROID_HOME=$ANDROID_HOME)"
(
  cd "$mobile/android"
  ./gradlew assembleRelease ${arch:+-PreactNativeArchitectures=$arch} --no-daemon
)

apk="$mobile/android/app/build/outputs/apk/release/app-release.apk"
echo
echo "== measured APK"
ls -l "$apk"
printf 'bytes: '
stat -c%s "$apk"
printf 'MB:    '
awk -v bytes="$(stat -c%s "$apk")" 'BEGIN { printf "%.2f (decimal MB)\n", bytes / 1000000 }'
printf 'MiB:   '
awk -v bytes="$(stat -c%s "$apk")" 'BEGIN { printf "%.2f\n", bytes / 1048576 }'
printf 'sha256: '
sha256sum "$apk" | cut -d' ' -f1
echo
echo "== largest entries (uncompressed)"
# sed reads to the end; head would close the pipe early and fail the script under pipefail.
unzip -l "$apk" | sort -k1,1nr | sed -n '1,15p'
