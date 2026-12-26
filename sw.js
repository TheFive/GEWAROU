// Offline: App-Dateien komplett vorhalten, Kartenkacheln beim Ansehen merken.
// Bei jeder Änderung an der App VERSION erhöhen, sonst bekommt das iPhone sie nicht.
const VERSION = 5;
const APP = `app-${VERSION}`, TILES = 'tiles';
const MAX_TILES = 3000, FRESH_MS = 30 * 864e5;
const FILES = ['./', 'app.js', 'gpx.js', 'heat.js', 'db.js', 'style.css', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(APP).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('app-') && k !== APP) await caches.delete(k);
  await self.clients.claim();
})()));

let puts = 0;
async function tile(e) {
  const cache = await caches.open(TILES), hit = await cache.match(e.request.url);
  if (hit && Date.now() - hit.headers.get('x-gespeichert') < FRESH_MS) return hit;
  try {
    const res = await fetch(e.request);
    if (!res.ok) return hit ?? res;
    const copy = res.clone();
    e.waitUntil((async () => {
      try {
        await cache.put(e.request.url, new Response(await copy.blob(),
          { headers: { 'content-type': 'image/png', 'x-gespeichert': Date.now() } }));
        if (puts++ % 50 === 0) {
          const keys = await cache.keys(); // älteste zuerst
          await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_TILES)).map(k => cache.delete(k)));
        }
      } catch { /* Speicher voll: Kachel nur anzeigen */ }
    })());
    return res;
  } catch (err) {
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (/(^|\.)tile\.(openstreetmap|opentopomap)\.org$/.test(u.hostname)) return e.respondWith(tile(e));
  if (u.origin !== location.origin) return;
  e.respondWith(caches.open(APP)
    .then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }))
    .then(r => r ?? fetch(e.request)));
});
