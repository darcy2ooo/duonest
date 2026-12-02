// DuoNest service worker: offline shell + push notifications
const CACHE = 'duonest-v102';
const SHELL = ['./', './index.html', './styles.css', './app.js', './config.js', './manifest.webmanifest', './vendor/supabase.js', './icons/icon-192.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // network first so updates show up; a failed or non-OK answer falls back to the cached copy, and a page asset is never swapped for index.html
  e.respondWith((async () => {
    try {
      const r = await fetch(new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }));
      if (!r.ok) throw new Error('status ' + r.status);
      const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return r;
    } catch (_) {
      const c = await caches.match(e.request, { ignoreSearch: true }); if (c) return c;
      if (e.request.mode === 'navigate') { const p = await caches.match('./index.html'); if (p) return p; }
      return fetch(e.request);
    }
  })());
});
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = { title: 'DuoNest', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'DuoNest', { body: d.body || '', tag: d.tag || 'duonest', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});
