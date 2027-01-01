// Работа без сети и обновление. Список файлов с отпечатками содержимого подставляет сборка.
// Страница берётся сначала из сети, поэтому новая версия видна при первом же заходе. Остальное лежит в кэше под ключом
// «путь?h=отпечаток»: новый код не получит старую модель, а при обновлении скачивается только изменившееся.
const HASH = {"app.css":"c0f0ae9c","app.js":"df4cf555","audio/air.mp3":"945c6c81","audio/beds.mp3":"01270bd2","audio/fight.mp3":"ffbc246b","audio/foes.mp3":"db0033fc","audio/lords.mp3":"4a23003d","audio/play.mp3":"edd9be13","audio/prism.mp3":"3d7f635c","audio/sky.mp3":"f461cffe","audio/spells.mp3":"447a280e","audio/towers.mp3":"7afcb216","audio/ui.mp3":"fa1457f8","audio/ways.mp3":"4f601124","audio/wild.mp3":"36ec5561","bench/7-22.json":"cd46a4aa","bench/9-24.json":"f780e9b1","icons/apple-touch-icon.png":"946839a0","icons/icon-192.png":"bd7703a5","icons/icon-512.png":"7190b63e","icons/icon-maskable-512.png":"c4d8701e","icons/icon.svg":"6411d3a4","index.html":"5c74e5b2","licenses.txt":"733e734f","manifest.webmanifest":"4d97727f","models/keep.glb":"0ac4f479","models/land.glb":"fb25c6ec","sprites/bosses.png":"261393ff","sprites/enemies.png":"ad004a3e","textures/cover.webp":"0f21f9c8"}, STORE = 'mmd-files', WAIT = 3000;
const key = f => new URL(`${f}?h=${HASH[f]}`, registration.scope).href;
async function fill(c) {
  const list = Object.keys(HASH);
  // по четыре сразу: телефон не захлёбывается
  await Promise.all([0, 1, 2, 3].map(async n => {
    for (let i = n; i < list.length; i += 4) {
      const k = key(list[i]);
      if (await c.match(k)) continue;
      const r = await fetch(k);
      if (!r.ok) throw new Error(list[i] + ' ' + r.status);
      await c.put(k, r);
    }
  }));
}
self.addEventListener('install', e => e.waitUntil(caches.open(STORE).then(fill).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  // раньше каждая версия хранилась целиком под именем mmd-<номер>
  for (const n of await caches.keys()) if (n.startsWith('mmd-') && n !== STORE) await caches.delete(n);
  const c = await caches.open(STORE), live = new Set(Object.keys(HASH).map(key));
  for (const r of await c.keys()) if (!live.has(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
async function page(url) {
  const net = fetch(url, { cache: 'no-cache' }).then(r => (r.ok ? r : null), () => null),
    fresh = await Promise.race([net, new Promise(ok => setTimeout(ok, WAIT, null))]);
  return fresh ?? (await (await caches.open(STORE)).match(key('index.html'))) ?? (await net) ?? Response.error();
}
async function file(e, f) {
  const c = await caches.open(STORE), k = key(f), hit = await c.match(k);
  if (hit) return hit;
  const r = await fetch(k);
  // кэш переполнен — не беда, файл уже у игры
  if (r.ok) e.waitUntil(c.put(k, r.clone()).catch(() => {}));
  return r;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  if (e.request.mode === 'navigate') return e.respondWith(page(u.href));
  const f = decodeURIComponent(u.href.slice(registration.scope.length).split(/[?#]/)[0]), h = u.searchParams.get('h');
  // чужой отпечаток: страница новее или старше этого файла, пусть решает сеть
  if (HASH[f] && (!h || h === HASH[f])) e.respondWith(file(e, f));
});
