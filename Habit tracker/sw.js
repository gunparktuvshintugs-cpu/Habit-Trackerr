/* STOA service worker — offline shell + notifications.
   The page (index.html) is fetched network-first so updates arrive on the next
   open; everything else is served from cache. Your data never passes through
   here: it lives in this device's localStorage. Bump VERSION after an update. */
const VERSION = 'stoa-v13';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // The app page: network first, cached copy when offline
  if (req.mode === 'navigate') {
    // cache: 'no-store' skips the browser's HTTP cache (GitHub Pages caches pages ~10 min)
    e.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
      .then(res => { if (!res.ok) throw new Error('bad'); return res; })
      .then(res => { const copy = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', copy)); return res; })
      .catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }

  // Own files, Google Fonts and the pinned PDF.js build: cache first, refresh in the background
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  const pdfjs = url.hostname === 'cdnjs.cloudflare.com' && url.pathname.startsWith('/ajax/libs/pdf.js/3.11.174/');
  const epub = (url.hostname === 'cdnjs.cloudflare.com' && url.pathname.startsWith('/ajax/libs/jszip/3.10.1/')) || (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/epubjs@0.3.93/'));
  if (url.origin === self.location.origin || fonts || pdfjs || epub) {
    e.respondWith(caches.open(VERSION).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
  }
  // Anything else (e.g. the optional weather API) goes straight to the network
});

// Tapping a reminder notification opens STOA on the right view
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const view = (e.notification.data && e.notification.data.view) || 'home';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ type: 'stoa-view', view }); return c.focus(); } }
    return self.clients.openWindow('./?view=' + encodeURIComponent(view));
  }));
});
