const CACHE = 'vehicle-scan-v11';
const CORE = ['./','index.html','manifest.webmanifest','config.js','app.css','app.js','core.js','db.js','jalali.js','auth.js','files.js','locations.js','places.js','targets.js','scan.js','support.js','register.js','identify.js','stats.js','import.js','reports.js','datepick.js','idreports.js','backup.js','icon-192.png','icon-512.png','xlsx.full.min.js','barcode-reader.js','Vazirmatn.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).pathname.endsWith('/targets.json')) { e.respondWith(fetch(e.request, { cache: 'no-store' }).catch(() => new Response('', { status: 503 }))); return; }
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r && r.ok && new URL(e.request.url).origin === location.origin) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
