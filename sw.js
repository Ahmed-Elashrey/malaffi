const CACHE = 'malaffi-hosted-v16';
/* the page itself plus the PDF libraries: small, cached first so the app opens offline */
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png',
  './lib/pdf-lib.min.js', './lib/pdf.min.js', './lib/pdf.worker.min.js', './lib/tesseract.min.js', './lib/jpegjs.js', './lib/fontkit.umd.min.js', './lib/NotoNaskhArabic-Regular.ttf'];
/* the OCR data: large, cached right after so text recognition works offline too */
const EXTRA = ['./ocr/core.js.gz.b64', './ocr/ara.gz.b64', './ocr/eng.gz.b64', './ocr/worker.gz.b64'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE).catch(() => {});
    await Promise.allSettled(EXTRA.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    /* no skipWaiting: a new build must never take the page over mid-session, so it
       waits and activates on the next natural open */
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const nav = e.request.mode === 'navigate';
  if (nav) {
    /* the page itself: try the network first so a new build shows up on the next
       open, and fall back to the cached copy when there is no connection */
    e.respondWith((async () => {
      try {
        const res = await fetch(e.request, { cache: 'no-store' });
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
        }
        return res;
      } catch (err) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {}); }
    return res;
  }).catch(() => Response.error())));
});
