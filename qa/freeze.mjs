// Первое появление каждой башни, врага и заклинания не останавливает игру: шейдеры собраны на экране загрузки.
// Настоящая сборка и настоящий цикл. Сначала node tools/build.mjs. node qa/freeze.mjs [--limit=300] [--dir=другая сборка]
// Рядом тикает отдельный поток: если он замер вместе с кадром, остановилась машина, а не игра. Такой прогон не в счёт и повторяется, до трёх раз.
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
const limit = +(process.argv.find(a => a.startsWith('--limit='))?.slice(8) ?? 300),
  dir = process.argv.find(a => a.startsWith('--dir='))?.slice(6),
  s = await (dir ? serve(0, { dir: path.resolve(dir) }) : serve());
let bad = 0,
  b;
/** true — машина мешала, судить нельзя. */
async function run() {
  bad = 0;
  // новый браузер: в прежнем шейдеры уже в кэше, и остановку было бы не поймать
  await b?.close();
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const p = await b.newPage(), t0 = Date.now();
  p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
  await p.goto(`http://127.0.0.1:${s.address().port}/`);
  await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
  console.log(`  загрузка до кнопки ${((Date.now() - t0) / 1000).toFixed(1)} с`);
  await p.locator('#starts .main').click();
  await p.waitForTimeout(1500);
  const r = await p.evaluate(async () => {
    let still = 0;
    const w = new Worker(URL.createObjectURL(new Blob(['let q=performance.now();setInterval(()=>{const t=performance.now();if(t-q>80)postMessage(t-q);q=t},10)'])));
    w.onmessage = e => (still = Math.max(still, e.data));
    await new Promise(q => setTimeout(q, 300));
    const P = __mmd, s = P.ctx.sim, heavy = () => P.stage.renderer.info.programs.filter(q => q.type === 'MeshLambertMaterial').length, had = heavy(), out = [],
      free = kind => s.level.hills.flatMap(h => h.slots).find(cell => s.can({ do: 'build', kind, cell }).ok),
      see = async (name, f) => { still = 0; f(); let l = performance.now(), top = 0; for (const t = l; performance.now() - t < 700; ) { await new Promise(requestAnimationFrame); top = Math.max(top, performance.now() - l); l = performance.now(); } out.push([name, Math.round(top), Math.round(still)]); };
    s.state.points = 1e5;
    for (const kind of ['spark', 'flame', 'frost', 'ray', 'gale', 'depth']) await see(kind, () => s.act({ do: 'build', kind, cell: free(kind) }));
    for (const t of [...s.state.towers]) await see('уровень 3', () => { s.act({ do: 'upgrade', tower: t.id }); s.act({ do: 'upgrade', tower: t.id, path: t.id % 2 ? 'a' : 'b' }); t.numb = 3; });
    for (const k of ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman', 'warlord', 'brood', 'wyrm', 'mole']) await see(k, () => P.crowd(s, 5, [k]));
    s.state.store.max = s.state.store.mana = 1e3;
    for (const spell of ['meteor', 'quake', 'dome', 'tide']) await see(spell, () => s.act({ do: 'cast', spell, at: s.state.enemies[0] }));
    return { out, fresh: heavy() - had };
  });
  const noise = r.out.filter(q => q[1] > limit && q[2] > limit / 2);
  if (noise.length && !r.fresh) return console.log(`  не в счёт, замирала вся машина: ${noise.map(q => `${q[0]} — кадр ${q[1]}, поток ${q[2]} мс`).join('; ')}`), true;
  for (const [n, ms, w] of r.out) if (ms > limit) { bad++; console.log(`  ✗ ${n}: кадр ${ms} мс, предел ${limit}, соседний поток стоял ${w}`); }
  if (r.fresh) { bad++; console.log(`  ✗ тяжёлых шейдеров собрано посреди игры: ${r.fresh}`); }
  console.log(bad ? 'НЕ ПРОШЛО' : '✓ без остановок', 'худший кадр', Math.max(...r.out.map(q => q[1])), 'мс');
  return false;
}
try {
  let k = 0;
  while (await run()) if (++k === 3) { bad++; console.log('НЕ СУДИМ: машина занята, повторите в тишине'); break; }
} catch (e) { bad++; console.log('СБОЙ', e.message.slice(0, 300)); } finally { await b?.close(); s.close(); s.closeAllConnections(); }
process.exitCode = bad ? 1 : 0;
