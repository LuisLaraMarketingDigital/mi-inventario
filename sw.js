// Solo para la versión web: guarda la app en el móvil para que abra sin internet. Sube el número en cada versión
const V = 'inventario-3', F = ['./', 'estilo.css', 'zxing.js', 'zxing_reader.wasm', 'lectura.js', 'lector.js', 'app.js', 'manifest.webmanifest', 'icono-180.png', 'letra/barlow-500.woff2', 'letra/barlow-700.woff2', 'letra/condensada-700.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(F.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('inventario-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
