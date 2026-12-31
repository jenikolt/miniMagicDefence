// Снимок земли (src/art/bake.ts) не отличить от живого рисунка: один и тот же кадр с ним и без него, на картах с рекой, болотом, утёсами, засухой, после постройки, со следами боя.
// node qa/land.mjs — печатает долю отличных пикселей и пишет qa/shots/land-*.png, где разница больше допуска
import { chromium } from 'playwright-core';
import path from 'node:path';
import sharp from 'sharp';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { lateText, OPEN_LATE } from './late.mjs';
const { js, css } = await bundle(), free = await slot(), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('console', m => ['error', 'warning'].includes(m.type()) && (bad++, console.log('  ✗', m.text().slice(0, 300))));
  p.on('pageerror', e => (bad++, console.log('  ✗', e.message)));
  await attach(p, { js, css });
  await p.goto('http://qa.local/?qa&quality=2');
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  await p.addStyleTag({ content: 'body>*:not(canvas){visibility:hidden!important}' });
  const fresh = n => `s=P.createSim(P.makeLevel(${n}));c.use(s);s.state.points=1e5;c.run.paused=true;P.step(.03);`,
    build = `s.level.hills.flatMap(h=>h.slots.slice(0,2)).slice(0,8).forEach((cell,i)=>s.act({do:'build',kind:['spark','flame','frost','ray'][i%4],cell}));c.flush();`,
    CASES = {
      'река 5, засуха': [fresh(5), 24, 24], 'река 5, край': [fresh(5), 40, 40], 'болото 3': [fresh(3), 16, 28], 'утёсы 9': [fresh(9), 24, 34], 'гроза 33': [fresh(33), 24, 24], 'верхний угол 7': [fresh(7), 4, 4],
      'постройка после снимка 7': [fresh(7) + build, 24, 24],
      'поздний бой 7': [`s=${OPEN_LATE}(${lateText(7, 22)});c.run.paused=false;for(let i=0;i<150;i++)P.tick(1/30);`, 24, 24], 'поздний бой 9': [`s=${OPEN_LATE}(${lateText(9, 24)});c.run.paused=false;for(let i=0;i<150;i++)P.tick(1/30);`, 24, 24],
    };
  for (const [name, [code, x, z]] of Object.entries(CASES)) {
    const shot = async on => {
      const used = await p.evaluate(on => { const P = __mmd, u = P.ctx.art.base; const was = u.value; if (!on) u.value = 0; P.stage.renderer.shadowMap.needsUpdate = true; P.draw(); u.value = was; return was; }, on);
      if (on && !used) { bad++; console.log(`  ✗ ${name}: снимка нет, земля рисуется вживую`); }
      return sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    };
    await p.evaluate(`(()=>{const P=__mmd,c=P.ctx;let s;${code}c.run.paused=true;c.stage.look(${x},${z},1);P.step(.03,2)})()`);
    const A = await shot(false), B = await shot(true), n = A.data.length / 3, D = Buffer.alloc(A.data.length);
    // видно ли снимок вообще: перекрасить его в белый и посмотреть, сколько экрана сменилось
    await p.evaluate(() => { const P = __mmd, u = P.ctx.art.baseMap; window.__keep = u.value; const t = new P.THREE.DataTexture(new Float32Array(1920 * 1440 * 4).fill(1), 1920, 1440, P.THREE.RGBAFormat, P.THREE.FloatType); t.needsUpdate = true; u.value = t; });
    const W = await shot(true); await p.evaluate(() => { __mmd.ctx.art.baseMap.value.dispose(); __mmd.ctx.art.baseMap.value = window.__keep; });
    let any = 0, far = 0, seen = 0;
    for (let i = 0; i < n; i++) if (Math.abs(W.data[i * 3 + 2] - B.data[i * 3 + 2]) > 12) seen++;
    seen /= n; if (seen < 0.15) { bad++; console.log(`  ✗ ${name}: снимок занимает только ${(seen * 100).toFixed(0)} % экрана`); }
    for (let i = 0; i < n; i++) { const d = Math.max(...[0, 1, 2].map(k => Math.abs(A.data[i * 3 + k] - B.data[i * 3 + k]))); if (d) any++; if (d > 24) far++; D[i * 3] = Math.min(255, d * 4); }
    const ok = far / n < 0.001;
    if (!ok) { bad++; for (const [k, q] of [['live', A], ['base', B], ['diff', { data: D }]]) await sharp(q.data, { raw: { width: A.info.width, height: A.info.height, channels: 3 } }).png().toFile(path.join(ROOT, `qa/shots/land-${name.replace(/[ ,]+/g, '-')}-${k}.png`)); }
    console.log(`  ${ok ? '✓' : '✗'} ${name}: отличается ${(any / n * 100).toFixed(3)} % пикселей, заметно ${(far / n * 100).toFixed(3)} %; из снимка ${(seen * 100).toFixed(0)} % экрана`);
  }
} finally { await b.close(); free(); }
console.log(bad ? `НЕ ПРОШЛО ${bad}` : '✓ снимок земли совпадает с живым рисунком');
process.exitCode = bad ? 1 : 0;
