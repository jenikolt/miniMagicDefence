// Карты и партии в настоящем браузере: первая партия учебная, сохранение, порознь удаление, перезагрузка, перевод сохранения первой итерации.
// node qa/vault.mjs [--size=390x844 --touch]
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (([, k, v]) => [k, v ?? '1'])(s.match(/^--([^=]+)=?(.+)?$/)))),
  [width, height] = (a.size ?? '1280x720').split('x').map(Number),
  code = await bundle({ minify: true }),
  free = await slot(),
  err = [];
let b, bad = 0;
const check = (n, ok, x = '') => (console.log(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: a.touch ? 3 : 1, hasTouch: !!a.touch, isMobile: !!a.touch }), p = await c.newPage();
  p.setDefaultTimeout(5000);
  p.on('pageerror', e => err.push(e.stack?.slice(0, 300)));
  p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 300)));
  await attach(p, code);
  const boot = async () => { await p.goto('http://qa.local/?qa'); await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 }); },
    click = async (sel, text) => { const l = text ? p.locator(sel, { hasText: text }).first() : p.locator(sel).first(); await (a.touch ? l.tap() : l.click()); await p.evaluate(() => { for (let i = 0; i < 6; i++) __mmd.tick(1 / 30); }); await p.waitForTimeout(120); },
    get = f => p.evaluate(`(()=>{const c=__mmd.ctx,s=c.sim,t=s.state;return (${f})})()`),
    build = () => p.evaluate(() => { const s = __mmd.ctx.sim; s.act({ do: 'build', kind: 'spark', cell: s.level.hills.flatMap(h => h.slots)[0] }); __mmd.tick(1 / 30); }),
    leave = async () => { await click('nav button:nth-child(3)'); await click('.box.menu button', 'Выйти'); },
    rows = () => p.evaluate(() => ['games', 'maps'].map(k => document.querySelectorAll(`.${k} li`).length));
  await boot();
  check('в первый раз списка нет', !(await p.locator('#starts button', { hasText: 'Карты' }).count()));
  await click('#starts button', 'Новая оборона');
  check('первая партия — учебная карта, без карточки', await get('s.level.mission.lesson && !c.run.paused'));
  await click('#skip');
  check('обучение пропускается', await p.evaluate(() => document.querySelector('#skip').hidden));
  await leave();
  check('нетронутая партия в список не попала', !(await p.locator('#starts button', { hasText: 'Карты' }).count()));
  await click('#starts button', 'Новая оборона');
  check('после обучения предлагают карту', !!(await p.locator('.box.map canvas').count()));
  const n1 = await p.locator('.box.map h2').textContent();
  await click('.box.map button', 'Другая карта');
  check('«Другая карта» меняет карту', (await p.locator('.box.map h2').textContent()) !== n1);
  await click('.box.map button', 'Оборонять');
  const seed = await get('s.level.seed');
  await build();
  await click('nav button:nth-child(3)');
  await click('.box.menu button', 'Сохранить карту');
  check('карта сохранена', !!(await p.locator('.box.menu button', { hasText: 'Карта сохранена' }).count()));
  await click('.box.menu button', 'Выйти');
  // вторая партия на другой карте, карту не сохраняем
  await click('#starts button', 'Новая оборона');
  await click('.box.map button', 'Оборонять');
  await build();
  await leave();
  await boot();
  await click('#starts button', 'Карты');
  check('после перезагрузки две партии и одна карта', String(await rows()) === '2,1', await rows());
  // удаляем партию на сохранённой карте: карта остаётся
  await click('.games li:nth-child(2) .x:not(.f)');
  await click('.box.ask button', 'Оставить');
  check('отказ ничего не удаляет', String(await rows()) === '2,1', await rows());
  await click('.games li:nth-child(2) .x:not(.f)');
  await click('.box.ask button', 'Удалить');
  check('удалена только партия', String(await rows()) === '1,1', await rows());
  await boot();
  await click('#starts button', 'Карты');
  check('удаление пережило перезагрузку', String(await rows()) === '1,1', await rows());
  await click('.maps button', 'Играть');
  await click('.box.map button', 'Оборонять');
  check('сохранённая карта та же', (await get('s.level.seed')) === seed);
  // падение: рекорд этой карты
  await build();
  await p.evaluate(() => { const s = __mmd.ctx.sim; s.act({ do: 'wave' }); s.state.score = 777; s.state.castle.hp = 0; for (let i = 0; i < 240; i++) __mmd.tick(1 / 30); });
  check('итог показан, карта уже сохранена', !!(await p.locator('.box.end button', { hasText: 'Карта сохранена' }).count()));
  await click('.box.end button', 'В начало');
  await click('#starts button', 'Карты');
  check('павшая партия из списка ушла, у карты рекорд', String(await rows()) === '1,1' && /777/.test(await p.locator('.maps li').innerText()), await p.locator('.box.library').innerText());
  await click('.maps .x:not(.f)');
  await click('.box.ask button', 'Удалить');
  check('удалена только карта', String(await rows()) === '1,0', await rows());
  // сохранение первой итерации: одна партия под именем last, без ретрансляторов и условий
  await p.evaluate(async () => {
    const P = __mmd, s = P.createSim(P.makeLevel(5)), pack = a => btoa(String.fromCharCode(...a)), l = { ...s.level, version: 1, layers: Object.fromEntries(Object.entries(s.level.layers).map(([k, v]) => [k, pack(v)])) };
    s.act({ do: 'build', kind: 'spark', cell: s.level.hills.flatMap(h => h.slots)[0] });
    const t = s.snapshot();
    t.v = 1; t.wave = 6; delete t.relays; delete t.stats.relays; t.crystals.forEach(c => delete c.via); delete l.mission; l.hills = l.hills.map(({ crag, ...h }) => h);
    const d = await new Promise(ok => { const r = indexedDB.open('mmd'); r.onsuccess = () => ok(r.result); });
    await new Promise(ok => { const x = d.transaction('games', 'readwrite'); x.objectStore('games').clear(); x.objectStore('games').put({ v: 1, at: Date.now(), level: l, state: t }, 'last'); x.oncomplete = ok; });
    d.close();
    localStorage.removeItem('mmd:last');
  });
  await boot();
  await click('#starts button', 'Продолжить');
  await p.evaluate(() => { for (let i = 0; i < 60; i++) __mmd.tick(1 / 30); });
  check('партия первой итерации продолжается', await get('t.wave===6 && t.towers.length===1 && Array.isArray(t.relays) && !!s.level.mission'));
  await leave();
  await boot();
  await click('#starts button', 'Карты');
  check('переведённая партия в списке одна', String(await rows()) === '1,0', await rows());
  check('ошибок нет', !err.length, err);
} catch (e) { check('сбой', false, e.message.slice(0, 600)); await b?.contexts()[0]?.pages()[0]?.screenshot({ path: 'qa/shots/vault-fail.png' }).catch(() => {}); } finally { await b?.close(); free(); }
console.log(bad ? 'НЕ ПРОШЛО' : 'всё', `${width}×${height}`);
process.exitCode = bad ? 1 : 0;
