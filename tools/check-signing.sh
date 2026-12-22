#!/bin/bash
# The other gate: an APK is not publishable unless it carries the Malaffi certificate.
# Run it on the built file, before it goes anywhere near the site, the release or the repo.
#   tools/check-signing.sh app.apk
# Reads the expected fingerprint from tools/expected-signing-cert.txt.
# Needs apksigner (the build kit ships it) or, failing that, openssl and a JAR signature
# block inside the APK. If neither can read the certificate it fails rather than guess.
set -euo pipefail
APK="${1:?usage: tools/check-signing.sh app.apk}"
HERE=$(cd "$(dirname "$0")" && pwd)
[ -f "$APK" ] || { echo "FAIL: no such file: $APK" >&2; exit 2; }

EXPECTED=$(grep -v '^[[:space:]]*#' "$HERE/expected-signing-cert.txt" | tr -d ' \t\r' | grep -v '^$' | head -1)
[ -n "$EXPECTED" ] || { echo "FAIL: expected-signing-cert.txt has no fingerprint in it." >&2; exit 2; }

actual=""
if command -v apksigner >/dev/null 2>&1; then
  actual=$(apksigner verify --print-certs "$APK" 2>/dev/null \
    | sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | head -1 | tr 'a-f' 'A-F')
fi
if [ -z "$actual" ]; then
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  unzip -q -o "$APK" 'META-INF/*' -d "$TMP" 2>/dev/null || true
  RSA=$(ls "$TMP"/META-INF/*.RSA "$TMP"/META-INF/*.DSA "$TMP"/META-INF/*.EC 2>/dev/null | head -1 || true)
  if [ -n "$RSA" ] && command -v openssl >/dev/null 2>&1; then
    actual=$(openssl pkcs7 -inform DER -in "$RSA" -print_certs 2>/dev/null \
      | openssl x509 -noout -fingerprint -sha256 2>/dev/null | sed 's/^.*=//' | tr 'a-f' 'A-F')
  fi
fi
[ -n "$actual" ] || {
  echo "FAIL: could not read the signing certificate of $APK." >&2
  echo "      Install apksigner, or sign with the JAR scheme so META-INF carries the cert." >&2
  exit 2; }

norm() { printf '%s' "$1" | tr -d ':' | tr 'a-f' 'A-F'; }
if [ "$(norm "$actual")" = "$(norm "$EXPECTED")" ]; then
  echo "OK: signed with the Malaffi certificate ($actual)"
  exit 0
fi

cat >&2 <<MSG
FAIL: this APK is signed with a different certificate than the app people already have.
  expected: $EXPECTED
  actual:   $actual

Do not publish it. Android will refuse to install it over the copy that is already on
their phones, and every one of them would have to uninstall first. A build never
generates a new key: the keystore lives in Mido's Google Drive and its password is in
the vault — docs/apk-signing.md says exactly where, and how to back it up.
If you believe the key really is lost, stop and say so out loud before going further.
MSG
exit 1
