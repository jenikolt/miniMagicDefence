// Первое появление каждой башни, врага и заклинания не останавливает игру: шейдеры собраны на экране загрузки.
// Настоящая сборка и настоящий цикл. Сначала node tools/build.mjs. node qa/freeze.mjs [--limit=300]
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
const limit = +(process.argv.find(a => a.startsWith('--limit='))?.slice(8) ?? 300),
  s = await serve(),
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
try {
  const p = await b.newPage(), t0 = Date.now();
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
  await p.goto(`http://127.0.0.1:${s.address().port}/`);
  await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
  console.log(`  загрузка до кнопки ${((Date.now() - t0) / 1000).toFixed(1)} с`);
  await p.locator('#starts .main').click();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    const P = __mmd, s = P.ctx.sim, heavy = () => P.stage.renderer.info.programs.filter(q => q.type === 'MeshLambertMaterial').length, had = heavy(), out = [],
      free = kind => s.level.hills.flatMap(h => h.slots).find(cell => s.can({ do: 'build', kind, cell }).ok),
      see = async (name, f) => { f(); let l = performance.now(), top = 0; for (const t = l; performance.now() - t < 700; ) { await new Promise(requestAnimationFrame); top = Math.max(top, performance.now() - l); l = performance.now(); } out.push([name, Math.round(top)]); };
    s.state.points = 1e5;
    for (const kind of ['spark', 'flame', 'frost', 'ray', 'gale', 'depth']) await see(kind, () => s.act({ do: 'build', kind, cell: free(kind) }));
    for (const t of [...s.state.towers]) await see('уровень 3', () => { s.act({ do: 'upgrade', tower: t.id }); s.act({ do: 'upgrade', tower: t.id }); });
    for (const k of ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman']) await see(k, () => P.crowd(s, 5, [k]));
    s.state.store.max = s.state.store.mana = 1e3;
    for (const spell of ['meteor', 'quake', 'dome', 'tide']) await see(spell, () => s.act({ do: 'cast', spell, at: s.state.enemies[0] }));
    return { out, fresh: heavy() - had };
  });
  for (const [n, ms] of r.out) if (ms > limit) { bad++; console.log(`  ✗ ${n}: кадр ${ms} мс, предел ${limit}`); }
  if (r.fresh) { bad++; console.log(`  ✗ тяжёлых шейдеров собрано посреди игры: ${r.fresh}`); }
  console.log(bad ? 'НЕ ПРОШЛО' : '✓ без остановок', 'худший кадр', Math.max(...r.out.map(q => q[1])), 'мс');
} catch (e) { bad++; console.log('СБОЙ', e.message.slice(0, 300)); } finally { await b.close(); s.close(); s.closeAllConnections(); }
process.exitCode = bad ? 1 : 0;
