#!/usr/bin/env bash
# Builds the Android APK that can be handed out: a clean prebuild, signed with the app's own key.
# It stops when the key is missing, checks the finished APK was signed with it, and only then
# copies it to .scratch/release/progres-<version>-arm64-v8a.apk. Any other release build is signed
# with the public debug key: share the file from .scratch/release and no other.
#
#   scripts/build-release-apk.sh
#
# The APK is for 64-bit ARM phones only, like the size budget it is measured against. It does not
# install on an older 32-bit phone.
#
# Environment (all optional):
#   PROGRES_SIGNING  the signing properties file, an absolute path (default
#                    ~/.config/progres-release/signing.properties), with one `name=value` line each
#                    for storeFile (an absolute path), storePassword, keyAlias and keyPassword
#   ANDROID_HOME     default ANDROID_SDK_ROOT, else ~/Android/Sdk
#
# Raise `version` and `android.versionCode` in apps/mobile/app.json first: Android refuses an
# update whose versionCode is lower than the installed one.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
export PROGRES_SIGNING="${PROGRES_SIGNING:-$HOME/.config/progres-release/signing.properties}"

fail() {
  echo "$*" >&2
  exit 1
}

[[ -f "$PROGRES_SIGNING" ]] || fail "no signing file at $PROGRES_SIGNING; see the header of this script"
property() { sed -n "s/^$1=//p" "$PROGRES_SIGNING"; }

fingerprint() {
  STORE_PASSWORD="$(property storePassword)" keytool -exportcert -keystore "$(property storeFile)" \
    -alias "$(property keyAlias)" -storepass:env STORE_PASSWORD | sha256sum | cut -d' ' -f1
}
expected="$(fingerprint)" || fail "cannot read the key $PROGRES_SIGNING describes: check its path, alias and password"

"$root/scripts/measure-android-size.sh" --clean

built="$root/apps/mobile/android/app/build/outputs/apk/release/app-release.apk"
apksigner="$(find "$ANDROID_HOME/build-tools" -name apksigner -type f | sort -V | tail -1)"
signed="$("$apksigner" verify --print-certs "$built" | sed -n 's/^.*certificate SHA-256 digest: //p')"
[[ "$signed" == "$expected" ]] || fail "the APK is signed with $signed, not the release key $expected"

version="$(node -p 'require(process.argv[1]).expo.version' "$root/apps/mobile/app.json")"
apk="$root/.scratch/release/progres-$version-arm64-v8a.apk"
mkdir -p "$(dirname "$apk")"
cp "$built" "$apk"
echo
echo "signed with the release key, SHA-256 $signed"
echo "$apk"
