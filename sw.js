/* =====================================================================
   Theniet Go — Service Worker (PWA)
   استراتيجية «الشبكة أولاً مع تخزين احتياطي»:
   - المحتوى يُجلب دائماً من الشبكة عندما يكون الاتصال متاحاً (بلا نسخة قديمة).
   - عند انقطاع الإنترنت: نُقدّم نسخة مخزّنة، أو صفحة البداية كبديل.
   - لا نتدخّل في مسارات الـ API (/api/...) ولا في الموارد الخارجية.
   ===================================================================== */
const CACHE = 'thenia-go-shell-v3';
const SHELL = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png', '/logo.png'];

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

/* =====================================================================
   🔔 إشعارات التطبيق الفورية (Push + Notification) لمتابعي المحلات
   ===================================================================== */
const NOTIF_ICON = '/icon-192.png';

// إظهار إشعار (يُستدعى من الـ push أو من رسالة الصفحة)
function showNotif(title, body, url, tag) {
  return self.registration.showNotification(title || 'Theniet Go', {
    body: body || '',
    icon: NOTIF_ICON,
    badge: NOTIF_ICON,
    dir: 'rtl',
    lang: 'ar',
    tag: tag || undefined,
    renotify: !!tag,
    data: { url: url || '/' }
  });
}

// 📥 إشعار مُرسَل من السيرفر عبر Push
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { try { d = { title: e.data && e.data.text() }; } catch { d = {}; } }
  const title = d.title || '🔔 جديد على Theniet Go';
  const body = d.body || 'هناك منشور جديد — اضغط للمشاهدة!';
  const url = d.url || d.click_url || '/';
  e.waitUntil(showNotif(title, body, url, d.tag));
});

// 🖐️ عند الضغط على الإشعار: فتح التطبيق على الوجهة المطلوبة
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) { try { c.postMessage({ type: 'notif-click', url: target }); } catch {} return c.focus(); }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

// 📨 رسالة من الصفحة لإظهار إشعار محلي (جرس داخل التطبيق يعمل حتى والتطبيق في الخلفية)
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'show-notification') {
    e.waitUntil(showNotif(d.title, d.body, d.url, d.tag));
  }
});
