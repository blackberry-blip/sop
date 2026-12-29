const CACHE_NAME = 'churmuri-task-pwa-v10';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/qr-manifest.json',
  '/favicon.svg',
  '/app-icon-192.png',
  '/app-icon-512.png',
  '/apple-touch-icon.png',
  '/qr-icon.svg',
  '/qr-icon-192.png',
  '/qr-icon-512.png',
  '/qr-icon-maskable-512.png',
  '/qr-apple-touch-icon.png',
  '/notification-icon.png',
  '/notification-badge.png'
];

// Install event: Pre-cache core PWA assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// Activate event: Clear legacy caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

function shouldBypassCache(request, url) {
  if (request.method !== 'GET') return true;
  if (url.origin !== self.location.origin) return true;
  if (url.origin.includes('supabase.co')) return true;

  const p = url.pathname;
  // Never cache Vite dev modules, HMR/client scripts, or source files
  if (
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/@') ||
    p.startsWith('/api/') ||
    url.search.includes('t=') ||
    url.search.includes('v=')
  ) {
    return true;
  }

  return false;
}

// Fetch event: Network-first for HTML navigation, cache-first only for static build assets
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (shouldBypassCache(event.request, url)) {
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
            }
          })
          .catch(() => { /* offline mode */ });
        return cachedResponse;
      }

      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });
        return networkResponse;
      });
    })
  );
});

// Web Push event: display OS-level notification even when app is closed
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Churmuri Task',
    body: 'You have an operational update waiting.',
    url: '/',
    tag: 'sop-fast',
    renotify: false,
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' ? parsed.title.slice(0, 120) : payload.title,
          body: typeof parsed.body === 'string' ? parsed.body.slice(0, 320) : payload.body,
          url: typeof parsed.url === 'string' ? parsed.url : '/',
          tag: typeof parsed.tag === 'string' ? parsed.tag.slice(0, 80) : payload.tag,
          renotify: Boolean(parsed.renotify),
          kind: typeof parsed?.data?.kind === 'string' ? parsed.data.kind : 'default',
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text.slice(0, 320);
    }
  }

  const safeUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/') && !payload.url.startsWith('//')
      ? payload.url
      : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        const sameOrigin = windowClients.filter((c) => c.url.startsWith(self.location.origin));
        const hasVisibleForegroundClient = sameOrigin.some(
          (c) => c.visibilityState === 'visible'
        );

        // When the app is open on screen, deliver inside the app only (no duplicate OS popup)
        if (hasVisibleForegroundClient) {
          for (const client of sameOrigin) {
            if (client.visibilityState === 'visible') {
              client.postMessage({
                type: 'SOP_FAST_PUSH',
                payload: { ...payload, url: safeUrl },
              });
            }
          }
          return undefined;
        }

        // Only show OS push notification when app is closed or in the background
        return self.registration.showNotification(payload.title, {
          body: payload.body,
          icon: '/notification-icon.png',
          badge: '/notification-badge.png',
          tag: payload.tag,
          renotify: payload.renotify,
          vibrate: [120, 60, 120],
          data: { url: safeUrl, kind: payload.kind || 'default' },
        });
      })
  );
});

// Notification click event: focus existing app tab or open same-origin path
self.addEventListener('notificationclick', (event) => {
  const isLunchTimer =
    event.notification?.tag === 'churmuri-lunch-break' ||
    event.notification?.data?.kind === 'lunch_timer' ||
    event.notification?.data?.kind === 'lunch_overdue';
  if (!isLunchTimer || event.action === 'scan_qr') {
    event.notification.close();
  }
  const rawUrl =
    event.action === 'scan_qr'
      ? '/?tab=tasks&action=lunch_return'
      : event.notification?.data?.url;
  const safePath =
    typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
  const targetUrl = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus();
          client.postMessage({ type: 'SOP_FAST_NAVIGATE', url: safePath });
          if ('navigate' in client && client.url !== targetUrl) {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
