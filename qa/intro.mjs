// Знакомство с каждым новым врагом: затишье перед его первой волной. Что сказано, какие карточки появились, влезает ли. node qa/intro.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const code = await bundle({ minify: true }), KINDS = ['flyer', 'digger', 'siege', 'leech', 'shaman'];
let bad = 0;
mkdirSync('qa/shots', { recursive: true });
async function go(width, height, touch) {
  const free = await slot(), shots = [], out = [];
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
    const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch })).newPage();
    p.on('pageerror', e => (bad++, console.log('ОШИБКА', e.message)));
    await attach(p, code);
    for (const kind of KINDS) {
      await p.goto('http://qa.local/?qa');
      await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
      const r = await p.evaluate(kind => {
        localStorage.clear();
        const P = __mmd;
        P.game.begin(9);
        const s = P.ctx.sim, t = s.state;
        t.points = 4000;
        s.level.hills.flatMap(h => h.slots).filter(q => s.route(q)).slice(0, 6).forEach((cell, i) => s.act({ do: 'build', kind: ['spark', 'flame', 'frost'][i % 3], cell }));
        for (const k of ['infantry', 'pack', 'armor', 'flyer', 'digger', 'siege', 'leech', 'shaman']) { if (k === kind) break; t.stats.kills[k] = 5; }
        t.wave = 11;
        t.next = { n: 12, groups: [{ kind: 'infantry', gate: 0, count: 6, at: 0, gap: 1, power: 1 }, { kind, gate: 1, count: 3, at: 2, gap: 1, power: 1 }] };
        for (let i = 0; i < 60; i++) P.tick(1 / 30);
        P.step();
        const g = document.querySelector('#goal').getBoundingClientRect(), d = document.querySelector('#dock').getBoundingClientRect();
        return { goal: document.querySelector('#goal b').textContent, hint: document.querySelector('#goal small').textContent, cards: [...document.querySelectorAll('#tray .card b')].map(e => e.textContent).join(' '), wide: g.left >= 0 && g.right <= innerWidth, free: Math.round(d.top - g.bottom) };
      }, kind);
      const ok = /Новый враг/.test(r.goal) && r.hint.includes('Чем бить') && r.wide && r.free > height * 0.33;
      if (!ok) bad++;
      out.push(`  ${ok ? '✓' : '✗'} ${kind}: «${r.goal}» ${r.hint} [${r.cards}] до панели ${r.free} px`);
      shots.push(await p.screenshot());
    }
    await sharp({ create: { width: width * shots.length, height, channels: 3, background: '#000' } }).composite(shots.map((input, i) => ({ input, left: i * width, top: 0 }))).png().toFile(`qa/shots/intro-${width}.png`);
  } catch (e) { bad++; out.push('СБОЙ ' + e.message.slice(0, 400)); } finally { await b?.close(); free(); }
  console.log(`${width}×${height}\n${out.join('\n')}`);
}
await Promise.all([go(390, 844, true), go(844, 390, true)]);
process.exitCode = bad ? 1 : 0;
