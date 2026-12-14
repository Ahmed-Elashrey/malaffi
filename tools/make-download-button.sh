#!/bin/bash
# Redraw docs/download-button.png with the release number on it.
#   tools/make-download-button.sh 1.4
# The README links to releases/latest/download/malaffi.apk, so only the number here
# goes out of date; this is the one place it is typed.
set -e
V="${1:?usage: tools/make-download-button.sh <version>}"
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
sed "s/{{VERSION}}/$V/" tools/download-button.html > "$TMP/button.html"
cp -r lib "$TMP/lib"
( cd "$TMP" && python3 -m http.server 8931 --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > "$TMP/srv.pid" )
sleep 1
PROFILE=$(mktemp -d)
google-chrome --headless=new --remote-debugging-port=9241 --no-sandbox --disable-gpu \
  --hide-scrollbars --window-size=1122,267 --user-data-dir="$PROFILE" about:blank >/dev/null 2>&1 &
CH=$!
for i in $(seq 1 40); do curl -s http://127.0.0.1:9241/json/version >/dev/null && break; sleep 0.3; done
node - "$TMP" <<'JS'
const fs=require('fs');
(async()=>{
  const list=await (await fetch('http://127.0.0.1:9241/json/list')).json();
  const page=list.find(t=>t.type==='page'); const ws=new WebSocket(page.webSocketDebuggerUrl);
  let id=0; const p=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){p.get(m.id)(m.result);p.delete(m.id);}};
  await new Promise(r=>ws.onopen=r);
  const send=(m,q={})=>new Promise(res=>{const i=++id;p.set(i,res);ws.send(JSON.stringify({id:i,method:m,params:q}));});
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1122,height:267,deviceScaleFactor:3,mobile:false});
  await send('Page.navigate',{url:'http://127.0.0.1:8931/button.html'});
  await new Promise(r=>setTimeout(r,2500));
  await send('Runtime.evaluate',{expression:'document.fonts.ready'});
  await new Promise(r=>setTimeout(r,600));
  const r=await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync('docs/download-button.png', Buffer.from(r.data,'base64'));
  console.log('docs/download-button.png redrawn');
  ws.close();
})();
JS
kill $CH 2>/dev/null || true
kill "$(cat "$TMP/srv.pid" 2>/dev/null)" 2>/dev/null || true
rm -rf "$TMP" "$PROFILE" 2>/dev/null || true
python3 -c "from PIL import Image; im=Image.open('docs/download-button.png'); assert im.size==(3366,801), im.size; print('size ok', im.size)"
