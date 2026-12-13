#!/bin/bash
# Stamp the build at deploy time, so nobody has to remember to do it by hand.
# The page carries the stamp and version.json carries the same one for the update check.
set -e
cd "$(dirname "$0")/.."
DATE=$(date +%Y-%m-%d)
TIME=$(date +%H:%M)
ISO="$DATE"T"$TIME"
python3 - "$ISO" <<'PY'
import io, json, re, sys
iso = sys.argv[1]
p = 'index.html'
h = io.open(p, encoding='utf-8').read()
h2 = re.sub(r"window\.MALAFFI_BUILD = '[^']*';", "window.MALAFFI_BUILD = '%s';" % iso, h, count=1)
if h2 != h:
    io.open(p, 'w', encoding='utf-8').write(h2)
v = {}
try:
    v = json.load(io.open('version.json', encoding='utf-8'))
except Exception:
    v = {}
v['version'] = v.get('version') or '1.2'
v['build'] = iso
v['built_at'] = iso
io.open('version.json', 'w', encoding='utf-8').write(json.dumps(v, ensure_ascii=False, indent=1) + '\n')
print('stamped', iso)
PY
