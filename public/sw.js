// Фото и сборка лежат под именами с хэшем: загруженное один раз больше не запрашивается.
const NAME = 'wertiso-files-1', KEEP = 900;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !/\/(p|assets)\//.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME); const hit = await c.match(e.request); if (hit) return hit;
    const r = await fetch(e.request);
    if (r.status === 200) e.waitUntil(c.put(e.request, r.clone()).then(async () => { const k = await c.keys(); for (const old of k.slice(0, Math.max(0, k.length - KEEP))) await c.delete(old); }).catch(() => {}));
    return r;
  })());
});
