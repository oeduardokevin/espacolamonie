const CACHE_NAME = 'lamonie-crm-v8';
const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // Navegações (troca de tela): rede primeiro; se cair, usa o app em cache e,
  // por último, a página offline — assim a tela nunca "quebra" sem internet.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(req)) || (await cache.match('/')) || (await cache.match('/offline.html'));
      })
    );
    return;
  }

  // Assets do próprio app (js/css/img/fonte): stale-while-revalidate.
  // Passa a funcionar offline depois da primeira visita.
  if (sameOrigin && ['script', 'style', 'image', 'font'].includes(req.destination)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => { if (res && res.status === 200) cache.put(req, res.clone()); return res; })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Demais requisições (APIs, Supabase, etc.): rede, com fallback ao cache se houver.
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});

// ─── Web Push: handle incoming push notifications ───
// Sempre mostra uma notificação. No iPhone, um push que chega e não exibe nada
// conta como "push silencioso" — depois de alguns, o iOS cancela a inscrição
// do app sem avisar. Por isso, payload vazio ou inválido vira um aviso genérico.
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      try { data = { body: event.data.text() }; } catch { data = {}; }
    }
  }

  const options = {
    body: data.body || 'Você tem uma nova atualização no CRM.',
    icon: data.icon || '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'default',
    renotify: true,
    timestamp: Date.now(),
    data: { url: data.url || '/admin' },
  };
  if (data.image) options.image = data.image;

  event.waitUntil(
    self.registration.showNotification(data.title || 'Espaço Lamoniê', options)
  );
});

// ─── Handle notification click ───
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/admin';

  // Links externos (ex.: wa.me para lembrete de cliente) abrem em nova janela,
  // sem tirar o CRM do lugar.
  const isExternal = /^https?:\/\//.test(url) && !url.includes(self.location.origin);
  if (isExternal) {
    event.waitUntil(self.clients.openWindow(url));
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin)) {
          try {
            client.navigate(url);
          } catch {
            client.postMessage({ type: 'navigate', url });
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
