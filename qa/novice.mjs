// Новичок: нажимает только то, что игра сама выделяет ([data-next]), остальное время ждёт. Должен дойти до падения замка.
// node qa/novice.mjs [--size=390x844 --touch] [--seed=N] [--min=8] [--taught] — без taught первая партия идёт на учебной карте
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (([, k, v]) => [k, v ?? '1'])(s.match(/^--([^=]+)=?(.+)?$/)))),
  [width, height] = (a.size ?? '1280x720').split('x').map(Number),
  tag = `novice-${width}-${a.seed ?? 11}${a.taught ? 't' : ''}`,
  { js, css } = await bundle({ minify: true }),
  free = await slot(),
  log = [];
let b, bad = 0;
mkdirSync('qa/shots', { recursive: true });
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: a.touch ? 3 : 1, hasTouch: !!a.touch, isMobile: !!a.touch })).newPage();
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.stack?.slice(0, 400))));
  p.on('console', m => m.type() === 'error' && (bad++, console.log('error', m.text().slice(0, 400))));
  await attach(p, { js, css });
  await p.goto('http://qa.local/?qa');
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  // карта известна заранее, чтобы проверка повторялась
  await p.evaluate(([s, t]) => { Math.random = () => (s - 0.5) / 1e6; if (t) localStorage.setItem('mmd:taught', '1'); }, [+(a.seed ?? 11), !!a.taught]);
  const t0 = Date.now(), used = {};
  let last = '', same = 0, wave = 0, idle = 0;
  for (let i = 0; i < 4000 && Date.now() - t0 < 80e3; i++) {
    const r = await p.evaluate(() => {
      const P = __mmd, s = P.ctx.sim.state;
      let goal = '';
      // живём, пока не появится, что нажать, но не дольше двух секунд
      for (let k = 0; k < 60; k++) {
        P.tick(1 / 30);
        if (k % 6 === 5 && [...document.querySelectorAll('[data-next]')].some(e => !e.hidden && (e.classList.contains('mark') || e.getBoundingClientRect().width))) break;
      }
      const end = document.querySelector('.box.end');
      if (end) return { end: end.innerText };
      goal = document.querySelector('#goal b')?.textContent ?? '';
      const all = [...document.querySelectorAll('[data-next]')].filter(e => !e.hidden).map(e => {
        const q = e.getBoundingClientRect(), dot = e.classList.contains('mark');
        return { x: q.x + q.width / 2, y: q.y + q.height / 2, w: dot ? 1 : q.width, name: dot ? 'метка' + (e.classList.contains('off') ? ' у края' : '') : (e.textContent || e.id).slice(0, 24), off: e.classList.contains('off'), covered: !dot && !e.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)) };
      }).filter(e => e.w);
      return { goal, all, wave: s.wave, phase: s.phase };
    });
    if (r.end) { log.push('ИТОГ ' + r.end.replace(/\n+/g, ' | ')); await p.screenshot({ path: `qa/shots/${tag}-end.png` }); wave = await p.evaluate(() => __mmd.ctx.sim.state.wave); break; }
    if (r.wave !== wave) { wave = r.wave; if (wave === 1 || wave % 4 === 0) { await p.evaluate(() => { for (let k = 0; k < 240; k++) __mmd.tick(1 / 30); __mmd.step(); }); await p.screenshot({ path: `qa/shots/${tag}-w${wave}.png` }); } }
    const n = r.all?.find(e => !e.covered) ?? r.all?.[0]; // под окном мерцает и заставка
    if (!n) {
      if (++idle < 150) continue; // пять минут игры без подсказок
      bad++;
      log.push('ТИШИНА: ' + (await p.evaluate(() => { const { ctx } = __mmd, s = ctx.sim.state; return JSON.stringify({ phase: s.phase, wave: s.wave, paused: ctx.run.paused, enemies: s.enemies.length, queue: s.queue.length, first: s.enemies[0], goal: document.querySelector('#goal')?.innerText, points: s.points }); })));
      await p.evaluate(() => __mmd.step());
      await p.screenshot({ path: `qa/shots/${tag}-stuck.png` });
      break;
    }
    idle = 0;
    const key = r.goal + n.name + Math.round(n.x) + Math.round(n.y);
    same = key === last ? same + 1 : 0;
    last = key;
    if (same > 6) { bad++; log.push(`ТУПИК: «${r.goal}» → ${n.name}, нажатие ничего не меняет`); await p.evaluate(() => __mmd.step()); await p.screenshot({ path: `qa/shots/${tag}-stuck.png` }); break; }
    if (n.covered) log.push('ЗАКРЫТО: ' + n.name);
    used[n.name.replace(/[\d\s]+.*/, '')] = (used[n.name.replace(/[\d\s]+.*/, '')] ?? 0) + 1;
    if (log.length < 90) log.push(`в${r.wave} «${r.goal}» → ${n.name}`);
    if (a.touch) await p.touchscreen.tap(n.x, n.y); else await p.mouse.click(n.x, n.y);
  }
  const min = +(a.min ?? 8), ok = log.at(-1)?.startsWith('ИТОГ') && wave >= min;
  if (!ok) bad++;
  console.log(log.slice(0, a.log ? 99 : 26).join('\n'), '\n…\n', log.at(-1));
  console.log(ok ? '✓' : '✗', `новичок ${width}×${height}: волна ${wave}, нужно ≥ ${min}, за ${((Date.now() - t0) / 1000).toFixed(0)} с`, JSON.stringify(used));
} catch (e) { bad++; console.log('СБОЙ', e.message.slice(0, 500)); } finally { await b?.close(); free(); }
process.exitCode = bad ? 1 : 0;
