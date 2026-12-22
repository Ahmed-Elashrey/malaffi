#!/bin/bash
# Put a built APK into the repo, but only after the signing gate passes.
#   tools/release-apk.sh path/to/app.apk 1.5
# It does not commit or push: it prints the sha256 and what to do next.
set -euo pipefail
cd "$(dirname "$0")/.."
APK="${1:?usage: tools/release-apk.sh app.apk <version>}"
V="${2:?usage: tools/release-apk.sh app.apk <version>}"

echo "checking the signature before anything else…"
bash tools/check-signing.sh "$APK"
echo ""

cp "$APK" "malaffi-$V.apk"
echo "copied to malaffi-$V.apk"
sha256sum "malaffi-$V.apk"
cat <<MSG

Next, in this order:
  1. tools/stamp.sh            (the page inside the APK must carry the same stamp)
  2. node tests/run.mjs        (the suite still has to pass)
  3. git add malaffi-$V.apk && git commit   (the APK travels with the site)
  4. upload the file as the release asset, then check the stable link downloads it
MSG
