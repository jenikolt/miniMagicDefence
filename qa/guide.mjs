// Справочник: открывается с заставки, из меню, клавишей и касанием отряда; в нём все враги, башни и заклинания; помещается и листается.
// node qa/guide.mjs — компьютер, телефон стоя и лёжа одновременно; кадры qa/shots/guide-*
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach } from '../tools/page.mjs';
const { js, css } = await bundle({}), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
async function run(n, width, height, touch) {
  const out = [], ok = (t, v, more = '') => { if (!v) bad++; out.push(`  ${v ? '✓' : '✗'} ${t} ${v ? '' : more}`); },
    c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch }), p = await c.newPage(), err = [];
  p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && err.push(m.text()));
  try {
    await attach(p, { js, css });
    await p.goto('http://qa.local/?qa');
    await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
    p.setDefaultTimeout(5000);
    const press = async s => { const l = typeof s === 'string' ? p.locator(s).first() : s; touch ? await l.tap() : await l.click(); },
      open = () => p.evaluate(() => !!document.querySelector('.box.guide')), snap = q => p.screenshot({ path: `qa/shots/guide-${n}-${q}.png` });
    await snap('title');
    await press(p.locator('#starts button', { hasText: 'Справочник' }));
    ok('открывается с заставки', await open());
    for (const [page, want] of [['foes', 8], ['towers', 7], ['spells', 4]]) {
      await press(`.tabs [data-page=${page}]`);
      await snap(page);
      const r = await p.evaluate(() => {
        const l = document.querySelector('.guide .cards'), q = l.getBoundingClientRect(), box = document.querySelector('.box.guide').getBoundingClientRect();
        l.scrollTop = 1e5;
        const last = l.lastElementChild.getBoundingClientRect(), wide = [...l.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('svg')).map(e => e.className || e.tagName);
        return { n: l.children.length, end: last.bottom <= q.bottom + 1, wide, fits: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth, odd: /undefined|NaN|\.\./.test(l.textContent), h: Math.round(q.height),
          small: [...document.querySelectorAll('.guide button')].map(e => [e.textContent || e.title, e.offsetWidth, e.offsetHeight]).filter(e => e[1] < 44 || e[2] < 44) };
      });
      ok(`${page}: ${want} карточек, все доступны`, r.n === want && r.end && r.fits && !r.wide.length && !r.odd && !r.small.length && r.h > 180, JSON.stringify(r));
    }
    await press('.guide .x');
    ok('крестик закрывает', !(await open()));
    await p.evaluate(() => { __mmd.game.begin(7); __mmd.step(1 / 30, 10); const s = __mmd.ctx.sim.state; s.points = 2000; __mmd.stage.look(s.next.groups[0] ? __mmd.ctx.sim.level.gates[s.next.groups[0].gate].cell.x : 20, __mmd.ctx.sim.level.gates[s.next.groups[0].gate].cell.z, 0, innerHeight / 2); __mmd.step(1 / 30, 20); });
    await snap('gate');
    const g = p.locator('.mark.gate:not(.squad) > span').first(), z = await g.boundingBox();
    ok('отряд у входа не меньше 44', z.width >= 44 && z.height >= 44, JSON.stringify(z));
    await press(g);
    ok('касание отряда открывает врага', await p.evaluate(() => !!document.querySelector('.guide .cards .near .now')));
    ok('башню касание не ставит', await p.evaluate(() => !__mmd.ctx.sim.state.towers.length));
    const t0 = await p.evaluate(() => { __mmd.step(1 / 30, 3); const t = __mmd.ctx.sim.state.time; __mmd.step(1 / 30, 30); return __mmd.ctx.sim.state.time - t; });
    ok('бой стоит, пока окно открыто', t0 === 0, String(t0));
    if (!touch) {
      await p.keyboard.press('n');
      ok('клавиши боя молчат', await p.evaluate(() => __mmd.ctx.sim.state.wave === 0));
      await p.keyboard.press('Escape');
      ok('Escape закрывает', !(await open()));
      await p.keyboard.press('h');
      ok('H открывает', await open());
      await p.keyboard.press('h');
    } else await press('.guide .x');
    const t1 = await p.evaluate(() => { __mmd.step(1 / 30, 3); const t = __mmd.ctx.sim.state.time; __mmd.step(1 / 30, 30); return __mmd.ctx.sim.state.time - t; });
    ok('закрыли — игра идёт', !(await open()) && t1 > 0.5, String(t1));
    await press('nav button:last-child');
    await press(p.locator('.box.menu button', { hasText: 'Справочник' }));
    ok('открывается из меню', await open());
    ok('без ошибок', !err.length, err.join(' | ').slice(0, 300));
  } catch (e) { ok('сбой', false, e.message.slice(0, 300)); }
  console.log(`${n} ${width}x${height}\n${out.join('\n')}`);
  await c.close();
}
await Promise.all([run('d', 1280, 720, false), run('m', 390, 844, true), run('l', 844, 390, true)]);
await b.close();
console.log(bad ? `НЕ ПРОШЛО: ${bad}` : '✓ справочник в порядке');
process.exitCode = bad ? 1 : 0;
