/* =====================================================================
   Theniet Go — Service Worker (PWA)
   استراتيجية «الشبكة أولاً مع تخزين احتياطي»:
   - المحتوى يُجلب دائماً من الشبكة عندما يكون الاتصال متاحاً (بلا نسخة قديمة).
   - عند انقطاع الإنترنت: نُقدّم نسخة مخزّنة، أو صفحة البداية كبديل.
   - لا نتدخّل في مسارات الـ API (/api/...) ولا في الموارد الخارجية.
   ===================================================================== */
const CACHE = 'thenia-go-shell-v2';
const SHELL = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png', '/icons/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== location.origin) return;          // الموارد الخارجية تمرّ كما هي
  if (url.pathname.startsWith('/api/')) return;        // لا تخزين لواجهات API

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || caches.match('/index.html')).then(
          (hit) => hit || new Response('أنت غير متصل بالإنترنت حالياً.', { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })
        )
      )
  );
});
