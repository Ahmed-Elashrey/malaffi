const CACHE = 'malaffi-hosted-v104';
/* Only the page and its icons are fetched up front. Everything else (the PDF libraries,
   the OCR engine and its data, the HEIC decoder) is cached the first time a feature
   actually asks for it, so opening the app does not pull megabytes in the background.
   Offline still works for every feature once it has been used once. */
const CORE = ['./', './manifest-v2.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    /* the copy kept for offline use is pulled from the network, not from the browser's
       cache: a cache entry up to ten minutes old must never become the offline page */
    await c.add(new Request('./', { cache: 'reload' })).catch(() => {});
    await c.add(new Request('./index.html', { cache: 'reload' })).catch(() => {});
    await c.addAll(CORE.filter(u => u !== './')).catch(() => {});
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
