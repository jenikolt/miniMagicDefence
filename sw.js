// Офлайн: всё приложение кладётся в кэш при установке. Версию и список файлов подставляет сборка.
const CACHE = 'mmd-a6a7b8933a', FILES = ["./","app.css","app.js","audio/air.mp3","audio/beds.mp3","audio/fight.mp3","audio/play.mp3","audio/prism.mp3","audio/sky.mp3","audio/ui.mp3","audio/wild.mp3","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/icon.svg","licenses.txt","manifest.webmanifest","models/keep.glb","models/land.glb","sprites/enemies.png","textures/cover.webp"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('mmd-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') { e.respondWith(caches.open(CACHE).then(c => c.match('./')).then(r => r || fetch(e.request))); return; }
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
