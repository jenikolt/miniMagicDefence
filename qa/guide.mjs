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
    for (const [page, want] of [['foes', 12], ['towers', 7], ['spells', 4], ['pairs', 3]]) {
      await press(`.tabs [data-page=${page}]`);
      await snap(page);
      const r = await p.evaluate(() => {
        const l = document.querySelector('.guide .cards'), q = l.getBoundingClientRect(), box = document.querySelector('.box.guide').getBoundingClientRect();
        l.scrollTop = 1e5;
        const last = l.lastElementChild.getBoundingClientRect(), wide = [...l.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('svg')).map(e => e.className || e.tagName);
        return { n: l.children.length, end: last.bottom <= q.bottom + 1, wide, fits: box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth, odd: /undefined|NaN|\.\./.test(l.textContent), h: Math.round(q.height),
          small: [...document.querySelectorAll('.guide button')].map(e => [e.textContent || e.title, e.offsetWidth, e.offsetHeight]).filter(e => e[1] < 44 || e[2] < 44) };
      });
      ok(`${page}: ${want} карточек, все доступны`, r.n === want && r.end && r.fits && !r.wide.length && !r.odd && !r.small.length && r.h > (page === 'pairs' ? 150 : 180), JSON.stringify(r));
    }
    await press('.guide .x');
    ok('крестик закрывает', !(await open()));
    await p.evaluate(() => { __mmd.game.begin(7); __mmd.step(1 / 30, 10); const s = __mmd.ctx.sim.state; s.points = 2000; __mmd.stage.look(s.next.groups[0] ? __mmd.ctx.sim.level.gates[s.next.groups[0].gate].cell.x : 20, __mmd.ctx.sim.level.gates[s.next.groups[0].gate].cell.z, 0, innerHeight / 2); __mmd.step(1 / 30, 20); });
    await snap('gate');
    const g = p.locator('.mark.gate:not(.squad) > span').first(), z = await g.boundingBox();
    ok('отряд у входа не меньше 44', z.width >= 44 && z.height >= 44, JSON.stringify(z));
    const hit = () => (touch ? p.touchscreen.tap(z.x + z.width / 2, z.y + z.height / 2) : p.mouse.click(z.x + z.width / 2, z.y + z.height / 2));
    // подпись легла на башню: касание достаётся башне
    const id = await p.evaluate(([x, y]) => { const P = __mmd, s = P.ctx.sim, c = P.ctx.stage, l = s.level; let best = null, d0 = 1e9; for (let i = 0; i < l.size * l.size; i++) { const cell = { x: i % l.size, z: Math.floor(i / l.size) }, q = c.project(cell.x + 0.5, 1.2, cell.z + 0.5), d = Math.hypot(q.x - x, q.y - y); if (d < d0 && s.can({ do: 'build', kind: 'spark', cell }).ok) { d0 = d; best = cell; } } s.act({ do: 'build', kind: 'spark', cell: best }); P.step(1 / 30, 60); return s.state.towers[0].id; }, [z.x + z.width / 2, z.y + z.height / 2]);
    await hit();
    ok('башня под подписью важнее подписи', !(await open()) && (await p.evaluate(id => __mmd.game.play.picked?.id === id, id)));
    await p.evaluate(id => { __mmd.game.play.select(null); __mmd.ctx.sim.act({ do: 'sell', tower: id }); __mmd.step(1 / 30, 30); }, id);
    await hit();
    const near = await p.evaluate(() => ({ near: !!document.querySelector('.guide .cards .near .now'), html: document.querySelector('.guide')?.className + '|' + document.querySelector('.guide .cards')?.innerHTML.slice(0, 160), phase: __mmd.ctx.sim.state.phase, sel: __mmd.game.play.sel, open: !!document.querySelector('.guide'), box: [...document.querySelectorAll('.mark.gate:not(.squad) > span')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }) }));
    ok('касание отряда открывает врага', near.near, JSON.stringify([near, z]));
    ok('башню касание не ставит', await p.evaluate(() => !__mmd.ctx.sim.state.towers.length));
    await p.waitForTimeout(400);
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
