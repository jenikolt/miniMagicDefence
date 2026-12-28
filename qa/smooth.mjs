// Плавность врагов: ведём одного по готовой картинке 60 кадров в секунду и смотрим, насколько неровно он движется. node qa/smooth.mjs
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const { js, css } = await bundle({}),
  free = await slot();
let b, bad = 0;
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  for (const [name, o] of [
    ['компьютер', { viewport: { width: 1280, height: 720 } }],
    ['телефон', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }],
  ])
    for (const [what, crowd] of [['один', 0], ['в толпе', 1]]) {
      const p = await (await b.newContext(o)).newPage();
      p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
      p.on('console', m => m.type() === 'error' && (bad++, console.log('ОШИБКА', m.text().slice(0, 600))));
      await attach(p, { js, css });
      await p.goto('http://qa.local/?qa');
      await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
      const r = await p.evaluate(async crowd => {
        const P = __mmd, c = P.ctx, st = c.stage;
        document.body.classList.add('bare');
        c.use(P.createSim(P.makeLevel(7)));
        const s = c.sim;
        s.state.castle.hp = s.state.castle.maxHp = 1e9;
        P.crowd(s, 250);
        const m = s.level.castle, far = e => Math.hypot(e.x - m.x, e.z - m.z),
          list = s.state.enemies.filter(e => e.kind === 'infantry').sort((a, z) => Math.abs(far(a) - 13) - Math.abs(far(z) - 13)), hero = list[0];
        // в толпе рядом идут ещё пятеро вплотную, иначе враг один
        s.state.enemies = crowd ? [hero, ...list.slice(1, 6)] : [hero];
        if (crowd) s.state.enemies.slice(1).forEach((e, i) => { e.x = hero.x + Math.sin(i * 1.26) * 0.15; e.z = hero.z + Math.cos(i * 1.26) * 0.15; });
        c.use(s);
        c.run.paused = false;
        st.look(hero.x, hero.z, 0);
        const f = c.entities.enemy(hero.id), cv = document.createElement('canvas'), W = (cv.width = 260), H = (cv.height = 260), g = cv.getContext('2d', { willReadFrequently: true });
        const at = [], N = 150;
        for (let i = 0; i < N + 30; i++) {
          // герой светится белым и держит одну позу: центр белого пятна — его место на экране
          for (const e of s.state.enemies) { const q = c.entities.enemy(e.id); if (q) { q.walk = 0; q.flash = e === hero ? 1.6 : 0; } }
          P.step(1 / 60, 1, false);
          const q = st.project(f.x, f.y + 0.6, f.z), k = devicePixelRatio, x0 = Math.round(q.x * k - W / 2), y0 = Math.round(q.y * k - H / 2);
          g.drawImage(st.canvas, -x0, -y0);
          const d = g.getImageData(0, 0, W, H).data;
          let l = 1e9, rr = -1, t = 1e9, bb = -1;
          for (let y = 0, j = 0; y < H; y++) for (let x = 0; x < W; x++, j += 4) if (d[j] > 225 && d[j + 1] > 225 && d[j + 2] > 225) { if (x < l) l = x; if (x > rr) rr = x; if (y < t) t = y; if (y > bb) bb = y; }
          // в толпе соседи заслоняют героя, и пятно врёт: берём место, куда его ставит слой врагов
          if (i >= 30) at.push(crowd ? [q.x * k, q.y * k] : rr < 0 ? null : [x0 + (l + rr) / 2, y0 + (t + bb) / 2]);
        }
        // отклонение от сглаженного за 0.35 с пути, экранные пиксели
        const R = 10, off = [], back = [];
        for (let i = R; i < at.length - R; i++) {
          const w = at.slice(i - R, i + R + 1);
          if (w.some(v => !v)) continue;
          const a = [0, 1].map(j => w.reduce((s, v) => s + v[j], 0) / w.length);
          off.push(Math.hypot(at[i][0] - a[0], at[i][1] - a[1]));
          const v = [0, 1].map(j => w.at(-1)[j] - w[0][j]), u = [0, 1].map(j => at[i][j] - at[i - 1][j]);
          back.push(Math.hypot(u[0], u[1]));
        }
        const rms = Math.sqrt(off.reduce((s, v) => s + v * v, 0) / off.length);
        return { пиксель: st.pixel, кадров: off.length, дрожь: +rms.toFixed(2), 'наибольший скачок': +Math.max(...back).toFixed(1) };
      }, crowd);
      const ok = r.кадров > 60 && r.дрожь <= 0.75 && r['наибольший скачок'] <= 2.3;
      if (!ok) bad++;
      console.log(ok ? '✓' : '✗', name, what, JSON.stringify(r));
      await p.context().close();
    }
} finally {
  await b?.close();
  free();
}
process.exitCode = bad ? 1 : 0;
