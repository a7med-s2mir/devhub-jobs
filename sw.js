/* DevHub Jobs — service worker */
const VERSION = 'devhub-jobs-v2';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('devhub-jobs-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.startsWith(new URL('job/', self.registration.scope).pathname)) return;

  // بيانات الوظائف: الشبكة أولًا، ولو فشلت نستخدم آخر نسخة محفوظة
  if (url.pathname.endsWith('jobs.json')) {
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(VERSION).then(c => c.put('jobs.json', copy)));
        }
        return res;
      }).catch(() => caches.match('jobs.json').then(r => r || new Response('{"jobs":[]}', { headers: { 'Content-Type': 'application/json' } })))
    );
    return;
  }

  // باقي الملفات: الكاش أولًا مع تحديث في الخلفية
  e.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
