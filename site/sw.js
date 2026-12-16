/* Offline support: app shell is cached on install; data files are cached as they are used
   (stale-while-revalidate), so any text you have opened or searched works offline. */
const VERSION = "mikra-v11";
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/qassist.js', 'js/engine.js', 'js/text.js', 'js/morph.js', 'js/glossary.js', 'js/tour.js', 'guide.html', 'js/lexica.js', 'css/lexica.css', 'css/workspace.css', 'js/layout.js', 'data/lexica/index.json', 'data/corpora.json', 'data/structure.json', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin !== location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
