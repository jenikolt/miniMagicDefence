// Страница ?test: бой идёт сам и даёт замер, голоса нажимаются, партия и рекорд игрока целы. node qa/bench.mjs — оба размера сразу, с настоящими часами
import { chromium } from 'playwright-core';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { report } from './benchlog.mjs';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const { js, css } = await bundle({ minify: true });
let bad = 0;
const check = (n, ok, x = '') => (console.log(`  ${ok ? '✓' : '✗'} ${n}`, ok ? '' : JSON.stringify(x)), ok || bad++);
async function run(w, h, touch) {
  const free = await slot(), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }), id = w + '×' + h;
  try {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 3 : 1, hasTouch: touch, isMobile: touch })).newPage(), err = [];
    p.on('pageerror', e => err.push(e.message));
    p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 200)));
    await attach(p, { js, css });
    const open = async q => { await p.goto('http://qa.local/?qa&live' + q); await p.waitForFunction(() => document.body.dataset.ready && (document.querySelector('.bench') || document.querySelector('#starts button')), null, { timeout: 60000 }); },
      saved = () => p.evaluate(() => new Promise(ok => { const r = indexedDB.databases ? indexedDB.databases() : Promise.resolve([]); r.then(async l => { const out = []; for (const { name } of l) { const d = await new Promise(k => { const o = indexedDB.open(name); o.onsuccess = () => k(o.result); }); for (const t of d.objectStoreNames) out.push([t, await new Promise(k => { const o = d.transaction(t).objectStore(t).getAll(); o.onsuccess = () => k(JSON.stringify(o.result)); })]); d.close(); } ok(JSON.stringify([out, Object.entries(localStorage).map(q => q[0] + '=' + q[1]).sort()])); }); }));
    // своя партия на той же карте, что и бой проверки: её легче всего испортить
    await open('');
    await p.evaluate(() => { const P = __mmd; P.game.begin(9); const s = P.ctx.sim; s.state.points = 900; const q = s.level.hills[0].slots[0]; s.act({ do: 'build', kind: 'spark', cell: q }); P.ctx.flush(); dispatchEvent(new Event('pagehide')); });
    await p.waitForTimeout(700);
    await open('&test');
    const was = await saved(); // после перехода: уход со страницы сам пишет партию
    // база могла не успеть до перехода — тогда партия в localStorage, игра берёт то, что новее
    check(`${id}: своя партия записана`, was.includes('spark'), was.slice(0, 80));
    check(`${id}: страница открылась, бои на месте`, (await p.locator('.bench .scroll > button').count()) === 2);
    const voices = p.locator('.bench .voices button'), n = await voices.count();
    check(`${id}: голосов ${n}`, n >= 30, n);
    for (let i = 0; i < n; i += 7) await voices.nth(i).click();
    const small = await p.evaluate(() => [...document.querySelectorAll('.bench button')].filter(b => b.getBoundingClientRect().height < 44).map(b => b.textContent));
    check(`${id}: кнопки не меньше 44`, !small.length, small);
    await p.screenshot({ path: path.join(ROOT, `qa/shots/bench-${w}-page.png`) });
    await p.locator('.bench .scroll > button').first().click();
    await p.waitForTimeout(9000);
    const mid = await p.evaluate(() => ({ foes: __mmd.ctx.sim.state.enemies.length, wave: __mmd.ctx.sim.state.wave, paused: __mmd.ctx.run.paused }));
    check(`${id}: идёт поздний бой`, mid.wave >= 20 && mid.foes > 20 && !mid.paused, mid);
    await p.screenshot({ path: path.join(ROOT, `qa/shots/bench-${w}-fight.png`) });
    // отвлеклись: пауза, меню и уход в другое приложение не должны попасть в замер
    const hp = await p.evaluate(() => __mmd.ctx.sim.state.castle.maxHp);
    check(`${id}: здоровье замка обычное`, hp <= 1000, hp);
    await p.locator('button[aria-label*="еню"], button[title*="еню"]').first().click();
    const menu = await p.locator('#modals .menu').textContent();
    check(`${id}: меню не обещает сохранить`, /Прервать проверку/.test(menu) && !/сохран/i.test(menu), menu.slice(0, 300));
    await p.waitForTimeout(1500);
    await p.keyboard.press('Escape');
    await p.evaluate(async () => {
      const hide = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, raf = window.requestAnimationFrame;
      hide(true);
      const wait = []; window.requestAnimationFrame = f => (wait.push(f), 0); // в фоне кадров нет
      await new Promise(r => setTimeout(r, 4000));
      window.requestAnimationFrame = raf; hide(false); wait.forEach(f => raf(f));
    });
    await p.waitForSelector('.bench .result', { timeout: 60000 });
    const res = await p.locator('.bench .result').textContent();
    await p.screenshot({ path: path.join(ROOT, `qa/shots/bench-${w}-result.png`) });
    check(`${id}: итог — ${res}`, /\d+ кадр/.test(res) && /мс/.test(res), res);
    const own = +(res.match(/Процессор занят ([\d,]+)/)?.[1] ?? '0').replace(',', '.');
    check(`${id}: доля процессора ${own} мс`, own > 0.2 && own < 20, res);
    // уход длился 4 с; кадры короче — это занятая машина, а не ошибка замера
    check(`${id}: перерывы не попали в замер`, +res.match(/самый долгий ([\d\s]+)/)[1].replace(/\s/g, '') < 3500, res);
    const [got] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), p.locator('.bench button', { hasText: 'Скачать замер' }).click()]),
      log = JSON.parse(readFileSync(await got.path(), 'utf8')), f = log.runs[0], sum = f.frames.reduce((a, q) => a + q[0], 0);
    check(`${id}: файл ${got.suggestedFilename()} — ${f.frames.length} кадров, видеокарта ${f.gpu.length} замеров`, sum > 24900 && sum < 27000 && f.breaks >= 1 && f.frames.every(q => q.length === 6) && (!log.gpuClock || f.gpu.length > 20), { sum, breaks: f.breaks, gpu: f.gpu.length, able: log.gpuClock });
    if (touch) console.log(report(log));
    const now = await saved();
    check(`${id}: партии и рекорды целы`, now === was, (i => [was.slice(i - 60, i + 60), now.slice(i - 60, i + 60)])([...now].findIndex((c, i) => c !== was[i])));
    await p.locator('.bench [data-esc]').click();
    check(`${id}: «К игре» возвращает заставку с «Продолжить»`, await p.locator('#starts button', { hasText: 'Продолжить' }).isVisible());
    check(`${id}: без ошибок`, !err.length, err);
  } finally { await b.close(); free(); }
}
await Promise.all([run(1280, 720, false), run(390, 844, true)]);
process.exitCode = bad ? 1 : 0;
