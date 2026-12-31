// Снимок игры в Chrome на видеокарте. Цикл не крутится: кадры считает step(). Очередь — два браузера на проект.
// node tools/shot.mjs --name=art-hall --size=1280x720 [--dpr=1] [--touch] [--quality=0..2] [--px=2 игровой пиксель] [--at=x,z середина кадра]
//   --seed=7 — карта; --crowd=250 — толпа врагов; --towers=spark:20,20;flame:28,18 — башни; без них --set=1 ставит по башне на ближние места
//   --kinds=flyer,digger — кто в толпе (по умолчанию первые трое; all — все восемь); --mana=99 — запас хранилища для заклинаний
//   --late=9:22 — настоящая партия умелого бота, волна 22 на карте 9 (снимки готовит qa/late.mjs); --t=6 — самая гуща
//   --wave=N — пропустить время до волны N; --t=1 — сколько секунд прожить до снимка (правила идут); --paused — правила стоят
//   --frames="0.4;1.2" — серия через столько секунд; --hud — показать интерфейс игры; --only=world,fx — остальные части заменить пустышками
//   --js=код до съёмки (async; P=__mmd, c=ctx, s=sim); --after=код перед каждым кадром; --eval=выражение — напечатать; --crop=x,y,w,h; --zoom=3 — увеличить вырезку
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { bundle, ROOT } from './bundle.mjs';
import { attach, slot } from './page.mjs';
import { lateText, OPEN_LATE } from '../qa/late.mjs';
const a = Object.fromEntries(
    process.argv.slice(2).map(s => {
      const m = s.match(/^--([^=]+)=?([\s\S]*)$/);
      return [m[1], m[2] || '1'];
    }),
  ),
  [w, h] = (a.size ?? '1280x720').split('x').map(Number),
  name = a.name ?? 'shot';
const { js, css } = await bundle({ only: a.only?.split(',') });
const free = await slot();
let b;
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: +(a.dpr ?? (a.touch ? 3 : 1)), hasTouch: !!a.touch, isMobile: !!a.touch });
  p.on('pageerror', e => console.log('ОШИБКА', e.stack?.slice(0, 900)));
  p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900)));
  await attach(p, { js, css });
  await p.goto(`http://qa.local/?qa&quality=${a.quality ?? (a.touch ? 1 : 2)}`);
  await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
  await p.evaluate(a => {
    const P = window.__mmd,
      c = P.ctx;
    if (a.hud) P.game.begin?.(a.seed ? +a.seed : 7);
    else {
      document.body.classList.add('bare');
      c.use(P.createSim(P.makeLevel(+(a.seed ?? 7))));
    }
    const s = c.sim,
      m = s.level.castle;
    s.state.points += a.towers || a.set ? 5000 : 0;
    const spots = a.towers
      ? a.towers.split(';').map(t => { const [k, x, z] = t.split(/[:,]/); return [k, +x, +z]; })
      : a.set
        ? s.level.hills.flatMap(h => h.slots.slice(0, 1)).sort((p, q) => Math.hypot(p.x - m.x, p.z - m.z) - Math.hypot(q.x - m.x, q.z - m.z)).slice(0, 6).map((q, i) => [['spark', 'flame', 'frost'][i % 3], q.x, q.z])
        : [];
    for (const [kind, x, z] of spots) {
      const r = s.act({ do: 'build', kind, cell: { x, z } });
      if (!r.ok) console.warn('башня не встала', kind, x, z, r.why);
    }
    c.flush();
    if (a.mana) s.state.store.max = s.state.store.mana = +a.mana;
    if (a.crowd) P.crowd(s, +a.crowd, a.kinds === 'all' ? ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman'] : a.kinds?.split(','));
    if (a.wave) for (let i = 0; i < 3e5 && s.state.wave < +a.wave && s.state.phase !== 'over'; i++) { if (s.state.phase === 'calm') s.act({ do: 'wave' }); s.step(); }
    if (a.crowd || a.wave) c.use(s);
    c.run.paused = !!a.paused || (!a.crowd && !a.wave && !a.run && !a.late);
    if (a.px) c.stage.zoom(+a.px);
    const [x, z] = (a.at ?? `${m.x + 0.5},${m.z + 0.5}`).split(',').map(Number);
    c.stage.look(x, z, 1);
  }, a);
  if (a.late) {
    await p.evaluate(`${OPEN_LATE}(${lateText(...a.late.split(':'))});__mmd.ctx.run.paused=${!!a.paused}`);
    if (!a.at) await p.evaluate(() => { const c = __mmd.ctx, m = c.sim.level.castle; c.stage.look(m.x + 0.5, m.z + 0.5, 1); });
  }
  if (a.js) await p.evaluate(`(async()=>{const P=__mmd,c=P.ctx,s=c.sim;${a.js}})()`);
  mkdirSync(path.join(ROOT, 'qa/shots'), { recursive: true });
  const times = a.frames ? a.frames.split(';').map(Number) : [+(a.t ?? 0.7)];
  for (const [i, t] of times.entries()) {
    if (a.after) await p.evaluate(`(async()=>{const P=__mmd,c=P.ctx,s=c.sim;${a.after}})()`);
    const info = await p.evaluate(async t => {
        const n = Math.max(1, Math.round(t * 30));
        for (let k = 0; k < n - 1; k += 6) {
          for (let j = 0; j < Math.min(6, n - 1 - k); j++) window.__mmd.tick(1 / 30);
          await new Promise(r => setTimeout(r)); // обещания игры успевают выполниться
        }
        return window.__mmd.step(1 / 30, 1);
      }, t),
      out = path.join(ROOT, 'qa/shots', `${name}${times.length > 1 ? '-f' + (i + 1) : ''}.png`);
    let buf = await p.screenshot();
    if (a.crop) {
      const [left, top, width, height] = a.crop.split(',').map(Number), z = +(a.zoom ?? 1);
      buf = await sharp(buf).extract({ left, top, width, height }).resize(width * z, height * z, { kernel: 'nearest' }).png().toBuffer();
    }
    await sharp(buf).toFile(out);
    console.log(out, JSON.stringify(info));
  }
  if (a.eval) console.log('eval →', JSON.stringify(await p.evaluate(`(()=>{const P=__mmd,c=P.ctx,s=c.sim;return (${a.eval})})()`)));
} catch (e) {
  console.log('СБОЙ', e.message.slice(0, 900));
  process.exitCode = 1;
} finally {
  await b?.close();
  free();
}
