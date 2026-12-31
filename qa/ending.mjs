// Окно итога и летопись после настоящих партий бота: снимки на трёх экранах, ничего не вылезает, кнопки на виду, каждая волна читается касанием.
// node qa/ending.mjs [--fresh] — партии доигрываются один раз и лежат в qa/tmp/ended; --fresh — доиграть заново
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { chromium } from 'playwright-core';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { BOTS, makeBot, pool } from './bots.mjs';
import { OPEN_LATE } from './late.mjs';
const DIR = path.join(ROOT, 'qa/tmp/ended'), file = (bot, seed) => path.join(DIR, `${bot}-${seed}.json`),
  GAMES = [['разумный', 9], ['новичок', 5]];
/** Партия до падения; снимок — за шаг до него. */
export function job(M, { bot, seed }) {
  const level = M.makeLevel(seed), sim = M.createSim(level), s = sim.state, think = makeBot(M, sim, BOTS[bot], seed);
  let was = null;
  while (s.phase !== 'over' && s.time < 7200) { if (s.castle.hp < 25 && s.tick % 5 === 0) was = sim.snapshot(); think(); sim.step(); }
  mkdirSync(DIR, { recursive: true });
  writeFileSync(file(bot, seed), JSON.stringify({ level: { ...level, layers: Object.fromEntries(Object.entries(level.layers).map(([k, v]) => [k, Array.from(v)])) }, state: was }));
  return s.wave;
}
if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const need = GAMES.filter(([b, s]) => process.argv.includes('--fresh') || !existsSync(file(b, s)));
  if (need.length) console.log('доиграно до волн', await pool(need.map(([bot, seed]) => ({ mod: import.meta.url, bot, seed }))));
  const code = await bundle({ minify: true });
  let bad = 0;
  const run = async (width, height, touch) => {
    const free = await slot(), out = [], check = (n, ok, x = '') => (out.push(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
    let b;
    try {
      b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
      const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch })).newPage(), err = [];
      p.on('pageerror', e => err.push(e.message.slice(0, 300)));
      await attach(p, code);
      await p.goto('http://qa.local/?qa');
      await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
      for (const [bot, seed] of GAMES) {
        const n = `${bot} ${seed}`;
        await p.evaluate(`(()=>{document.querySelectorAll('.veil').forEach(v=>v.querySelector('.quiet')?.click());__mmd.game.begin(1);const s=${OPEN_LATE}(${readFileSync(file(bot, seed), 'utf8')});s.state.castle.hp=.01;for(let i=0;i<3000&&s.state.phase!=='over';i++)__mmd.tick(1/30);for(let i=0;i<200&&!document.querySelector('.box.end');i++)__mmd.tick(1/30)})()`);
        await p.waitForTimeout(200);
        const snap = q => p.screenshot({ path: `qa/shots/end-${width}-${seed}${q}.png` });
        await snap('');
        const r = await p.evaluate(() => {
          const box = document.querySelector('.box.end'), sc = box?.querySelector('.scroll');
          if (!box) return { phase: __mmd.ctx.sim.state.phase };
          const w = box.getBoundingClientRect(), wide = [...sc.querySelectorAll('*')].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > w.right + 1 || q.left < w.left - 1); }).map(e => e.className || e.tagName),
            shut = [...box.querySelectorAll(':scope > .acts button')].filter(e => { const q = e.getBoundingClientRect(); return q.bottom > innerHeight || q.top < 0 || !e.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }).map(e => e.textContent),
            s = __mmd.ctx.sim.state, lines = [...box.querySelectorAll('.col')].map(c => (c.click(), box.querySelector('.wave-line').textContent));
          return { box: true, text: sc.innerText, wide, shut, cols: lines.length, reports: s.stats.reports.length, lines, heroes: box.querySelectorAll('.heroes li').length, pins: [...box.querySelectorAll('.pin')].map(e => { const q = e.getBoundingClientRect(), f = e.parentElement.getBoundingClientRect(); return q.x >= f.x - 12 && q.right <= f.right + 12 && q.y >= f.y - 12 && q.bottom <= f.bottom + 12; }), lords: box.querySelectorAll('.lords li').length, bosses: s.stats.bosses.length, scroll: sc.scrollHeight > sc.clientHeight };
        });
        check(`${n}: итог открылся`, r.box, r);
        if (!r.box) continue;
        check(`${n}: ничего не шире окна, кнопки на виду`, !r.wide.length && !r.shut.length, [r.wide, r.shut]);
        check(`${n}: столбик на каждую волну (${r.cols}), у каждого своя строка`, r.cols === r.reports && new Set(r.lines).size === r.cols, [r.cols, r.reports]);
        check(`${n}: отличившихся ${r.heroes}, метки на карте; вожаков ${r.lords}`, r.heroes > 0 && r.heroes === r.pins.length && r.pins.every(Boolean) && r.lords === r.bosses, r);
        check(`${n}: нет undefined и NaN`, !/undefined|NaN|null/.test(r.text + r.lines.join()), r.text);
        if (r.scroll) { await p.evaluate(() => (document.querySelector('.end .scroll').scrollTop = 330)); await snap('b'); await p.evaluate(() => (document.querySelector('.end .scroll').scrollTop = 9999)); await snap('c'); }
      }
      check('ошибок нет', !err.length, err);
    } catch (e) { check('сбой', false, e.message.slice(0, 500)); } finally { await b?.close(); free(); }
    console.log(`${width}×${height}\n${out.join('\n')}`);
  };
  await Promise.all([run(1280, 720, false), run(390, 844, true), run(844, 390, true)]);
  console.log(bad ? 'НЕ ПРОШЛО' : 'всё прошло');
  process.exitCode = bad ? 1 : 0;
}
