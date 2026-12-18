#!/bin/bash
# The Windows package he receives. One name, always the same: «ملفي.zip».
# The version and the build stamp live inside the app (version.json + the page), never in
# the file name, so a new build is simply the same file with newer contents.
#
# Everything INSIDE the zip is plain ASCII: Malaffi/ folder, Malaffi.exe, malaffi.ico.
# A zip entry with an Arabic name comes out of Windows Explorer as mojibake, because the
# archive name is read in the old code page. The Arabic name he sees is the window title
# and the taskbar label, which come from the app itself, not from a file name.
set -e
cd "$(dirname "$0")/.."
REPO="$PWD"
DK=/downloads/dk
OUT="${1:-$DK/ملفي.zip}"

python3 "$DK/build_nl.py"                       # page + version.json + config, from this repo
rm -rf "$DK/final/Malaffi"
mkdir -p "$DK/final/Malaffi"
cp -r "$DK/nl-build/resources" "$DK/final/Malaffi/resources"
cp "$DK/nl-build/neutralino.config.json" "$DK/final/Malaffi/"
cp "$DK/final/malaffi.ico" "$DK/final/Malaffi/malaffi.ico" 2>/dev/null || true
[ -f "$DK/final/Malaffi/malaffi.ico" ] || cp /tmp/malaffi.ico "$DK/final/Malaffi/malaffi.ico"
cp "$DK/nl-build/malaffi.exe" "$DK/final/Malaffi/Malaffi.exe"

rm -f "$OUT"
( cd "$DK/final" && zip -qr "$OUT" Malaffi )
echo "built $OUT"
unzip -l "$OUT" | tail -3
