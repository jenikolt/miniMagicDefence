// Нагрузка: 250 врагов всех восьми видов, 9 башен всех шести, заклинания каждые две секунды. CPU на кадр (правила, модули, отрисовка), вызовы, треугольники, программы. node qa/cpu.mjs [--slow=4] [--late=9:24,2:22 | --late=]
// Потом настоящие поздние бои умелого бота (qa/late.mjs): в них втрое больше башен, лучей и призм, чем в толпе.
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { lateText, OPEN_LATE } from './late.mjs';
const seed = +(process.argv.find(a => a.startsWith('--seed='))?.slice(7) ?? 33), // скалы и гроза: самая тяжёлая карта
  slow = +(process.argv.find(a => a.startsWith('--slow='))?.slice(7) ?? 4),
  late = (process.argv.find(a => a.startsWith('--late='))?.slice(7) ?? '9:24,2:22').split(',').filter(Boolean),
  { js, css } = await bundle({ minify: true }),
  free = await slot();
let b, bad = 0;
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  for (const [name, o, limit] of [
    ['компьютер', { viewport: { width: 1920, height: 1080 } }, { calls: 200, cpu: 6 }],
    ['телефон', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, { calls: 120, cpu: 16 }],
  ]) {
    const p = await (await b.newContext(o)).newPage();
    p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
    await attach(p, { js, css });
    await p.goto('http://qa.local/?qa');
    await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
    if (o.isMobile) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow });
    const r = await p.evaluate(async seed => {
      const P = __mmd, c = P.ctx;
      c.use(P.createSim(P.makeLevel(seed)));
      const s = c.sim, m = s.level.castle;
      s.state.points += 9000;
      const q = s.level.hills.flatMap(h => h.slots).sort((a, z) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(z.x - m.x, z.z - m.z)).slice(0, 9);
      q.forEach((cell, i) => s.act({ do: 'build', kind: ['spark', 'flame', 'frost', 'ray', 'gale', 'depth'][i % 6], cell }));
      P.crowd(s, 330, ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman']);
      s.state.enemies.length = Math.min(250, s.state.enemies.length);
      for (const e of s.state.enemies) e.hp = e.maxHp = 1e7;
      s.state.castle.hp = s.state.castle.maxHp = 1e9;
      c.use(s);
      c.run.paused = false;
      P.step(1 / 30, 30);
      Object.assign(P.perf, { sim: 0, parts: 0, draw: 0, frames: 0 });
      let info;
      const T = [];
      for (let i = 0; i < 150; i++) {
        if (i % 60 === 0) {
          s.state.store.mana = 1e6;
          for (const spell of ['meteor', 'quake', 'dome', 'tide']) { s.state.cool[spell] = 0; s.act({ do: 'cast', spell, at: s.state.enemies[i] }); }
        }
        const t = performance.now();
        info = P.step(1 / 30, 1, false);
        T.push(performance.now() - t);
        if (i % 10 === 0) await new Promise(r => setTimeout(r));
      }
      T.sort((a, z) => a - z);
      const f = k => +(P.perf[k] / P.perf.frames).toFixed(2);
      return { врагов: s.state.enemies.length, sim: f('sim'), parts: f('parts'), draw: f('draw'), p95: +T[142].toFixed(1), ...info };
    }, seed);
    const cpu = r.sim + r.parts + r.draw, ok = cpu <= limit.cpu && r.calls <= limit.calls;
    if (!ok) bad++;
    console.log(ok ? '✓' : '✗', name + (o.isMobile ? ` (процессор замедлен ×${slow})` : ''), `CPU ${cpu.toFixed(1)} из ${limit.cpu} мс, вызовов ${r.calls} из ${limit.calls}`, JSON.stringify(r));
    for (const q of late) {
      const r = await p.evaluate(`(async()=>{const P=__mmd,s=${OPEN_LATE}(${lateText(...q.split(':'))});P.ctx.run.paused=false;P.step(1/30,60);
        Object.assign(P.perf,{sim:0,parts:0,draw:0,frames:0});const T=[];let info,most=0;
        for(let i=0;i<150;i++){const t=performance.now();info=P.step(1/30,1,false);T.push(performance.now()-t);most=Math.max(most,info.calls);if(i%10===0)await new Promise(r=>setTimeout(r))}
        T.sort((a,z)=>a-z);const f=k=>+(P.perf[k]/P.perf.frames).toFixed(2);
        return{врагов:s.state.enemies.length,башен:s.state.towers.length,sim:f('sim'),parts:f('parts'),draw:f('draw'),p95:+T[142].toFixed(1),...info,most}})()`);
      const cpu = r.sim + r.parts + r.draw, ok = cpu <= limit.cpu && r.calls <= limit.calls;
      if (!ok) bad++;
      console.log(ok ? '✓' : '✗', `  бой ${q}: CPU ${cpu.toFixed(1)} из ${limit.cpu} мс, вызовов ${r.calls} из ${limit.calls}`, JSON.stringify(r));
    }
    await p.context().close();
  }
} finally {
  await b?.close();
  free();
}
process.exitCode = bad ? 1 : 0;
