/* Service Worker: la app funciona sin internet */
const VERSION = '9';
const CACHE = 'gimnasio-v' + VERSION;
/* Los nombres de CSS y JS llevan la versión: así una caché vieja del celular
   no puede devolver los archivos viejos cuando se publica una versión nueva. */
const SHELL = [
  'index.html',
  'css/styles.v9.css',
  'js/app.v9.js',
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
      urls.push('img/ex/' + db + '_0.webp', 'img/ex/' + db + '_1.webp');
    });
    return urls;
  } catch (e) {
    return [];
  }
}

/* Precarga las fotos en segundo plano, de a 6 para no saturar la red del celular. */
async function precacheImagenes(texto) {
  try {
    const cache = await caches.open(CACHE);
    const urls = imagenesDeRutinas(texto);
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i + 6).map(async (u) => {
        try {
          if (await cache.match(u)) return;
          const res = await fetch(u);
          if (res && res.ok) await cache.put(u, res);
        } catch (e) { /* se guardará al usarla */ }
      }));
    }
  } catch (e) { /* sin red: se guardan al usarlas */ }
}

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 'reload' ignora la caché HTTP del navegador: así la versión nueva queda completa.
    await Promise.all(SHELL.map(async (u) => {
      try {
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res && res.ok) await cache.put(u, res);
      } catch (e) { /* se reintenta en la próxima visita */ }
    }));
    try {
      const resp = await fetch('rutinas.json', { cache: 'no-store' });
      const texto = await resp.text();
      await cache.put('rutinas.json', new Response(texto, { headers: { 'Content-Type': 'application/json' } }));
    } catch (e) { /* sin red: el shell ya quedó cacheado */ }
    // Activar enseguida: las fotos pesadas no demoran la actualización de la app.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const claves = await caches.keys();
    await Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c)));
    await self.clients.claim();
  })());
  // Precarga de fotos en segundo plano, sin bloquear la activación.
  (async () => {
    try {
      const cache = await caches.open(CACHE);
      const resp = await cache.match('rutinas.json');
      if (resp) await precacheImagenes(await resp.text());
    } catch (e) { /* sin red: se guardan al usarlas */ }
  })();
});

self.addEventListener('message', (ev) => {
  if (ev.data && ev.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    ev.respondWith((async () => {
      try {
        const red = await fetch(req, { cache: 'no-store' });
        const cache = await caches.open(CACHE);
        cache.put('index.html', red.clone());
        return red;
      } catch (e) {
        return (await caches.match('index.html')) || Response.error();
      }
    })());
    return;
  }

  // Rutina: primero red, para que un cambio de rutina se vea al abrir la app.
  if (url.pathname.endsWith('/rutinas.json')) {
    ev.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const red = await fetch(req, { cache: 'no-store' });
        if (red && red.ok) {
          const texto = await red.clone().text();
          await cache.put('rutinas.json', new Response(texto, { headers: { 'Content-Type': 'application/json' } }));
        }
        return red;
      } catch (e) {
        return (await cache.match('rutinas.json')) || Response.error();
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
