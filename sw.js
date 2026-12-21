/* Service Worker: la app funciona sin internet */
const CACHE = 'gimnasio-v7';
const SHELL = [
  'index.html',
  'css/styles.css',
  'js/app.js',
  'rutinas.json',
  'manifest.webmanifest',
  'fonts/manrope-latin.woff2',
  'fonts/sora-latin.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

function imagenesDeRutinas(texto) {
  try {
    const r = JSON.parse(texto);
    const ids = new Set();
    Object.keys(r.ejercicios || {}).forEach((k) => {
      const db = r.ejercicios[k].db;
      if (db) ids.add(db);
    });
    const urls = [];
    ids.forEach((db) => {
      urls.push('img/ex/' + db + '_0.jpg', 'img/ex/' + db + '_1.jpg');
    });
    return urls;
  } catch (e) {
    return [];
  }
}

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((u) => cache.add(u).catch(() => {})));
    try {
      const resp = await fetch('rutinas.json');
      const texto = await resp.text();
      await cache.put('rutinas.json', new Response(texto, { headers: { 'Content-Type': 'application/json' } }));
      const imgs = imagenesDeRutinas(texto);
      await Promise.all(imgs.map((u) => cache.add(u).catch(() => {})));
    } catch (e) { /* sin red: el shell ya quedó cacheado */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    ev.respondWith((async () => {
      try {
        const red = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('index.html', red.clone());
        return red;
      } catch (e) {
        return (await caches.match('index.html')) || Response.error();
      }
    })());
    return;
  }

  ev.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const guardada = await cache.match(req, { ignoreSearch: true });
    if (guardada) {
      fetch(req).then((r) => { if (r && r.ok) cache.put(req, r.clone()); }).catch(() => {});
      return guardada;
    }
    try {
      const red = await fetch(req);
      if (red && red.ok) cache.put(req, red.clone());
      return red;
    } catch (e) {
      return Response.error();
    }
  })());
});
