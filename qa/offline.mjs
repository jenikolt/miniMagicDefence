// Готовая сборка: сервис-воркер, запуск без сети, выход новой версии, автономный файл. Сначала node tools/build.mjs.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { serve } from '../tools/serve.mjs';
import { ROOT } from '../tools/bundle.mjs';
const s = await serve(),
  url = `http://127.0.0.1:${s.address().port}/`,
  b = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'],
  });
let bad = 0;
const check = (n, ok, x = '') => (console.log(ok ? '✓' : '✗', n, x), ok || bad++),
  ready = p => p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 45000 });
/** Ждём сами: waitForFunction не дожидается ответа асинхронного условия и проходит сразу. */
async function until(p, what, f, arg) {
  for (let i = 0; i < 150; i++) {
    if (await p.evaluate(f, arg)) return;
    await p.waitForTimeout(200);
  }
  throw new Error('не дождались: ' + what);
}
const settled = p =>
  until(p, 'воркер запущен', async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
/** Игрок был в старой версии, на том же адресе вышла новая. */
async function update() {
  const COVER = 'textures/cover.webp',
    built = promisify(execFile)(process.execPath, [path.join(ROOT, 'tools/build.mjs'), '--probe']),
    from = {},
    s = await serve(0, from),
    home = `http://127.0.0.1:${s.address().port}/`,
    c = await b.newContext(),
    visit = async () => {
      const p = await c.newPage(),
        t = Date.now();
      await p.goto(home);
      const wait = Date.now() - t;
      await ready(p);
      const got = await p.evaluate(async f => {
        const r = await fetch(`${f}?h=${window.__STAMPS__[f]}`);
        return { code: !!window.__PROBE__, cover: (await r.arrayBuffer()).byteLength };
      }, COVER);
      return { p, wait, ...got };
    };
  try {
    const a = await visit();
    await settled(a.p);
    await a.p.close();
    await built;
    from.dir = path.join(ROOT, 'dist/probe');
    const n = await visit(),
      fresh = v => v.code && v.cover === a.cover + 8;
    check(
      'новая версия видна при первом заходе: код и картинка',
      !a.code && fresh(n),
      `код ${n.code ? 'новый' : 'старый'}, обложка ${a.cover} → ${n.cover}`,
    );
    // новый воркер всё скачал и убрал старое
    await until(
      n.p,
      'в кэше только новая версия',
      async f => {
        const k = (await (await caches.open('mmd-files')).keys()).map(r => r.url).filter(u => u.includes(f));
        return k.length === 1 && k[0].endsWith(window.__STAMPS__[f]);
      },
      COVER,
    );
    await n.p.close();
    from.hang = true;
    const h = await visit();
    check(
      'сеть зависла: игра из кэша, ждать не дольше трёх секунд',
      fresh(h) && h.wait < 4000,
      `страница через ${h.wait} мс, код ${h.code ? 'новый' : 'старый'}, обложка ${h.cover}`,
    );
    await h.p.close();
    s.close();
    s.closeAllConnections();
    check('после обновления игра идёт без сети', fresh(await visit()));
  } finally {
    s.close();
    s.closeAllConnections();
    await c.close();
  }
}
const updated = update().catch(e => check('обновление', false, e.message.slice(0, 300)));
try {
  const c = await b.newContext(),
    p = await c.newPage();
  await p.goto(url);
  await ready(p);
  await settled(p);
  await p.close();
  // первый вход с телефона
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    const t = await (await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true })).newPage();
    await t.goto(url);
    await ready(t);
    await t.locator('#starts .main').tap({ timeout: 5000 });
    check(`первый вход с телефона ${width}×${height}`, await t.evaluate(() => document.body.classList.contains('started')));
    await t.context().close();
  }
  s.close();
  s.closeAllConnections();
  const q = await c.newPage(),
    err = [];
  q.on('pageerror', e => err.push(e.message));
  q.on('console', m => /недоступ|не собрался/.test(m.text()) && err.push(m.text()));
  await q.goto(url);
  await ready(q);
  const audio = await q.evaluate(async () => (await fetch('icons/icon-192.png')).ok);
  check('без сети игра запускается, файлы в кэше', audio && !err.length, err.join('; '));
  check('лицензии в сборке', (await q.evaluate(async () => (await (await fetch('licenses.txt')).text()).length)) > 1000);
  const f = await (await b.newContext()).newPage(),
    e2 = [];
  f.on('pageerror', e => e2.push(e.message));
  f.on('console', m => /недоступ|не собрался/.test(m.text()) && e2.push(m.text()));
  await f.goto(pathToFileURL(path.join(ROOT, 'dist/miniMagicDefence.html')).href);
  await ready(f);
  check('автономный файл открывается с диска', !e2.length, e2.join('; '));
} catch (e) {
  check('сбой', false, e.message.slice(0, 300));
} finally {
  await updated;
  await b.close();
  s.close();
}
process.exitCode = bad ? 1 : 0;
