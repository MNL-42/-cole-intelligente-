// Service worker : l'application s'ouvre sans connexion. Les données Supabase ne sont JAMAIS interceptées ni mises en cache ici
// (la lecture hors connexion des données est gérée par l'application, par utilisateur, et effacée à la déconnexion).
const VERSION = 'ei-v1';
const IMAGES = 'ei-images';
const CORE = [
// <CORE>
  'assets/fonts/manrope-latin-400-normal.woff2',
  'assets/fonts/manrope-latin-500-normal.woff2',
  'assets/fonts/manrope-latin-600-normal.woff2',
  'assets/fonts/manrope-latin-700-normal.woff2',
  'assets/fonts/sora-latin-600-normal.woff2',
  'assets/fonts/sora-latin-700-normal.woff2',
  'assets/fonts/sora-latin-800-normal.woff2',
  'assets/icons/apple-touch-icon.png',
  'assets/icons/drc-flag.svg',
  'assets/icons/favicon.svg',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/logo.svg',
  'assets/icons/maskable-512.png',
  'assets/images/image-sources.json',
  'assets/images/repli.svg',
  'config.js',
  'css/components.css',
  'css/glass.css',
  'css/responsive.css',
  'css/style.css',
  'css/themes.css',
  'css/variables.css',
  'index.html',
  'js/admin/manage.js',
  'js/admin/members.js',
  'js/admin/structure.js',
  'js/admin/super.js',
  'js/app.js',
  'js/auth.js',
  'js/avatars.js',
  'js/data.js',
  'js/display.js',
  'js/errors.js',
  'js/files.js',
  'js/home.js',
  'js/icons.js',
  'js/images.js',
  'js/layout.js',
  'js/live.js',
  'js/notifications.js',
  'js/offline.js',
  'js/onboarding.js',
  'js/outbox.js',
  'js/parent/home.js',
  'js/permissions.js',
  'js/profile.js',
  'js/router.js',
  'js/share.js',
  'js/shared/announcements.js',
  'js/shared/assignments.js',
  'js/shared/chat.js',
  'js/shared/courses.js',
  'js/shared/lesson.js',
  'js/shared/library.js',
  'js/shared/messages.js',
  'js/shared/progress.js',
  'js/shared/quiz.js',
  'js/shared/sos.js',
  'js/shared/timetable.js',
  'js/student/home.js',
  'js/supabase.js',
  'js/teacher/assignment-edit.js',
  'js/teacher/attendance.js',
  'js/teacher/course-edit.js',
  'js/teacher/home.js',
  'js/teacher/quiz-edit.js',
  'js/ui.js',
  'manifest.json',
  'vendor/pdf.min.mjs',
  'vendor/pdf.worker.min.mjs',
  'vendor/supabase.js',
// </CORE>
];
const at = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(CORE.map((p) => c.add(new Request(at(p), { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ei-') && k !== VERSION && k !== IMAGES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

async function networkFirst(req, fallbackUrl) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (fallbackUrl && (await cache.match(at(fallbackUrl)))) || Response.error();
  }
}
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) { cache.put(req, res.clone()); trim(cache); }
  return res;
}
async function trim(cache, max = 80) { const ks = await cache.keys(); if (ks.length > max) await cache.delete(ks[0]); }

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.endsWith('supabase.co') || url.hostname.endsWith('supabase.in')) return;
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') return e.respondWith(networkFirst(req, 'index.html'));
    if (/\/(assets\/fonts|vendor)\//.test(url.pathname)) return e.respondWith(cacheFirst(req, VERSION));
    return e.respondWith(networkFirst(req));
  }
  if (req.destination === 'image') return e.respondWith(cacheFirst(req, IMAGES).catch(() => fetch(req)));
});
