// Запись партий настоящими нажатиями: выключена — ничего не хранится; включена посреди партии — партия сохранена с начала; файл пересчитывается правилами точно; продолжение, падение, размер, стирание. node qa/record.mjs [--size=390x844 --touch]
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { rules } from './bots.mjs';
import { habits, read, replay } from './replay.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (([, k, v]) => [k, v ?? '1'])(s.match(/^--([^=]+)=?(.+)?$/)))),
  [width, height] = (a.size ?? '1280x720').split('x').map(Number), touch = !!a.touch,
  code = await bundle({ minify: true }), M = await import(pathToFileURL(await rules('record-rules')).href), free = await slot(), err = [];
mkdirSync('qa/shots', { recursive: true });
let b, bad = 0;
const check = (n, ok, x = '') => (console.log(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 3 : 1, hasTouch: touch, isMobile: touch, acceptDownloads: true }), p = await c.newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', e => err.push(e.stack?.slice(0, 300)));
  p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 300)));
  await attach(p, code);
  const boot = async () => { await p.goto('http://qa.local/?qa'); await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 }); },
    tick = s => p.evaluate(async s => { for (let i = 0; i < s * 30; i++) { __mmd.tick(1 / 30); if (i % 90 === 89) await new Promise(r => setTimeout(r)); } }, s),
    click = async (sel, text) => { const l = text ? p.locator(sel, { hasText: text }).first() : p.locator(sel).first(); await (touch ? l.tap() : l.click()); await tick(0.2); await p.waitForTimeout(150); },
    menu = () => click('nav button:nth-child(3)'),
    back = () => click('.box.menu button', 'Вернуться'),
    chunks = () => p.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'mmd-log') && new Promise(ok => { const r = indexedDB.open('mmd-log'); r.onsuccess = () => { const d = r.result; const q = d.transaction('log').objectStore('log').count(); q.onsuccess = () => (d.close(), ok(q.result)); }; })),
    /** Player's hand: the same Play methods the buttons call, spread over n seconds of game. */
    act = n => p.evaluate(async n => {
      const P = __mmd, play = P.game.play, c = P.ctx;
      for (let k = 0; k < n * 2; k++) {
        const s = c.sim.state, f = k % 7;
        if (s.phase === 'over') break;
        if (f === 0) { const cell = play.freeSlot(); if (cell) play.do({ do: 'build', kind: ['spark', 'frost', 'flame'][s.towers.length % 3], cell }); }
        else if (f === 1 && s.towers.length) play.upgrade(s.towers[k % s.towers.length].id, k % 2 ? 'a' : 'b');
        else if (f === 2) play.key('KeyV');
        else if (f === 3 && s.towers.length) play.give(s.towers[(k * 5) % s.towers.length].id);
        else if (f === 4) play.tap(innerWidth * (0.3 + ((k * 0.13) % 0.4)), innerHeight * (0.35 + ((k * 0.07) % 0.3)), true);
        else if (f === 5) play.key('KeyN');
        else if (f === 6) { play.key('KeyQ'); play.cast({ x: 20.123456789, z: 22.987654321 }); play.key('Escape'); }
        if (k % 20 === 19) play.key('KeyX');
        for (let i = 0; i < 15; i++) P.tick(1 / 30);
        if (k % 6 === 5) await new Promise(r => setTimeout(r));
      }
      return { wave: c.sim.state.wave, tick: c.sim.state.tick };
    }, n),
    save = async () => { const [d] = await Promise.all([p.waitForEvent('download'), click('.box.ask button', 'Скачать')]), f = `qa/tmp/${touch ? 'touch-' : ''}record.txt`; await d.saveAs(f); return { name: d.suggestedFilename(), text: readFileSync(f, 'utf8') }; };
  await boot();
  await p.evaluate(() => { localStorage.setItem('mmd:taught', '1'); localStorage.setItem('mmd:known', '["ray","gale","depth","spells"]'); });
  await p.evaluate(() => __mmd.game.begin(5, false, true));
  await act(40);
  check('по умолчанию выключено и ничего не хранит', (await p.evaluate(() => __mmd.ctx.settings.log)) === false && !(await chunks()));
  await menu();
  check('выключено: кнопки файла нет', !(await p.locator('#log-file').isVisible()));
  await click('#set-log');
  check('переключатель запомнен, появилась кнопка файла', await p.locator('#log-file').isVisible() && await p.evaluate(() => JSON.parse(localStorage.getItem('mmd:settings')).log === true), await p.locator('.box.menu').innerText());
  check('меню помещается', await p.evaluate(() => { const m = document.querySelector('.box.menu'), r = m.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && m.scrollWidth <= m.clientWidth + 1; }));
  await p.evaluate(() => __mmd.step());
  await p.screenshot({ path: `qa/shots/record-menu-${width}.png` });
  await back();
  const t1 = await act(100);
  // страницу закрыли посреди боя, потом продолжили
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await p.waitForTimeout(400);
  await boot();
  await click('#starts button', 'Продолжить');
  await p.evaluate(() => { if (__mmd.ctx.run.paused) __mmd.game.play.key('Space'); });
  await act(60);
  await menu();
  await click('.box.menu button', 'Выйти');
  // обычная оборона до падения
  await p.evaluate(() => __mmd.game.begin(7));
  const t3 = await act(25);
  await p.evaluate(async () => { const P = __mmd, s = P.ctx.sim.state; for (let i = 0; i < 40000 && s.phase !== 'over'; i++) { if (s.phase === 'calm' && i % 150 === 0) P.game.play.key('KeyN'); P.tick(1 / 30); if (i % 300 === 299) await new Promise(r => setTimeout(r)); } });
  await tick(7);
  check('замок пал, итог предлагает файл записей', await p.locator('.box.end #log-file').isVisible(), t3);
  await p.evaluate(() => __mmd.step());
  await p.screenshot({ path: `qa/shots/record-end-${width}.png` });
  await click('#log-file');
  await p.screenshot({ path: `qa/shots/record-file-${width}.png` });
  check('стереть можно только после скачивания', !(await p.locator('.box.ask .danger').isVisible()));
  const f = await save(), all = read(f.text);
  check('в файле три партии', all.length === 3 && /^oborona-zapis-\d{4}-\d\d-\d\d-\d{4}\.txt$/.test(f.name), { n: all.length, name: f.name });
  check('первая записана с начала, хотя включили позже', all[0].lines[1].tick === 0 && !all[0].start.resumed && all[0].lines.some(q => q.kind === 'do' && q.tick < 300));
  check('вторая — продолжение той же партии', all[1].start.resumed && all[1].start.state.wave === t1.wave && all[1].start.level.seed === 5);
  check('третья кончилась падением', all[2].lines.at(-1).kind === 'end' && all[2].lines.at(-1).data[0] === 'fall');
  for (const [i, g] of all.entries()) {
    const r = replay(M, g), h = habits(g), ticks = g.lines.at(-1).tick - g.lines[0].tick, kb = g.lines.reduce((n, q) => n + JSON.stringify(Object.values(q)).length, 0) / 1024;
    check(`партия ${i + 1}: правила повторили её точно (сверок ${r.checks}, волна ${h.wave}, команд ${h.counts.do}, отказов ${h.counts.no ?? 0})`, !r.diff && r.checks > 20, r.diff);
    console.log(`    ${(ticks / 1800).toFixed(1)} мин игры, ${kb.toFixed(0)} КБ`);
  }
  check('об устройстве только экран, касания и уровень графики', !/Mozilla|Chrome|Windows|Android/.test(f.text));
  await click('.box.ask button', 'Стереть');
  check('стирание убирает всё', (await chunks()) === 0 && !(await p.locator('#log-file').isVisible()));
  check('ошибок на странице нет', !err.length, err);
} catch (e) {
  console.error(e);
  bad++;
} finally {
  await b?.close();
  free();
}
process.exitCode = bad ? 1 : 0;
