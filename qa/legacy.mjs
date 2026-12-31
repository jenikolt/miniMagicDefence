// Партия из опубликованной версии в новой сборке: старая игра с ветки gh-pages и новая на том же адресе. Сначала node tools/build.mjs.
// node qa/legacy.mjs [--ref=origin/gh-pages] — играем до волны 9 в старой, перезагружаемся посреди волны в новую, доигрываем
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from '../tools/serve.mjs';
import { slot } from '../tools/page.mjs';
import { ROOT } from '../tools/bundle.mjs';
const ref = process.argv.find(s => s.startsWith('--ref='))?.slice(6) ?? 'FETCH_HEAD',
  old = path.join(ROOT, 'qa/tmp/legacy-' + ref.replace(/\W/g, '-'));
if (ref === 'FETCH_HEAD') execFileSync('git', ['fetch', '-q', 'origin', 'gh-pages'], { cwd: ROOT });
rmSync(old, { recursive: true, force: true });
mkdirSync(old, { recursive: true });
execFileSync('git', ['--work-tree=' + old, 'restore', '--source=' + ref, '--worktree', '--', '.'], { cwd: ROOT });
const from = { dir: old }, s = await serve(0, from), home = `http://127.0.0.1:${s.address().port}/?qa`, free = await slot(), err = [];
const STATE_V = +readFileSync(path.join(ROOT, 'src/sim/schema.ts'), 'utf8').match(/STATE_V = (\d+)/)[1];
let bad = 0, b;
const check = (n, ok, x = '') => (console.log(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
try {
  b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const c = await b.newContext(),
    open = async q => {
      const p = await c.newPage();
      p.on('pageerror', e => err.push(e.message.slice(0, 300)));
      await p.goto(home + q);
      await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
      return p;
    },
    look = p => p.evaluate(() => { const s = __mmd.ctx.sim.state; return { wave: s.wave, phase: s.phase, points: Math.round(s.points), hp: Math.round(s.castle.hp), foes: s.enemies.length, towers: s.towers.map(t => t.kind + t.level).join(), relays: s.relays.length, seed: __mmd.ctx.sim.level.seed }; });
  const p = await open('');
  // карта с утёсами и призмой, девять волн, остановка в разгаре
  await p.evaluate(() => {
    const P = __mmd;
    P.game.begin(9);
    const s = P.ctx.sim, l = s.level, t = s.state, c = l.castle, near = l.hills.flatMap(h => h.slots).filter(q => s.route(q)).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    t.points = 4000;
    near.slice(0, 7).forEach((cell, i) => s.act({ do: 'build', kind: ['spark', 'flame', 'frost'][i % 3], cell }));
    for (let i = 0, n = 0; i < 48 * 48 && n < 2; i++) n += +s.act({ do: 'relay', cell: { x: i % 48, z: (i / 48) | 0 } }).ok * +(Math.hypot((i % 48) - c.x, ((i / 48) | 0) - c.z) < 12 || 0);
    for (let i = 0; i < 4; i++) { s.act({ do: 'source' }); s.act({ do: 'crystal' }); s.act({ do: 'upgrade', tower: t.towers[i].id }); }
    for (let k = 0; k < 60000 && t.phase !== 'over' && !(t.wave === 9 && t.enemies.length > 5); k++) { if (t.phase === 'calm') s.act({ do: 'wave' }); t.castle.hp = Math.max(t.castle.hp, 60); s.step(); }
    P.ctx.flush?.();
    dispatchEvent(new Event('pagehide'));
  });
  await p.waitForTimeout(600);
  const was = await look(p), v = await p.evaluate(() => [__mmd.ctx.sim.state.v, __mmd.ctx.sim.level.version]);
  await p.close();
  from.dir = path.join(ROOT, 'dist/site');
  const n = await open('&new');
  check('на заставке есть «Продолжить»', !!(await n.locator('#starts button', { hasText: 'Продолжить' }).count()));
  await n.locator('#starts button', { hasText: 'Продолжить' }).click({ timeout: 5000 });
  const now = await look(n), w = await n.evaluate(() => [__mmd.ctx.sim.state.v, __mmd.ctx.sim.level.version]);
  check(`партия та же: волна ${was.wave}, башен ${was.towers.split(',').length}, врагов ${was.foes}`, JSON.stringify(was) === JSON.stringify(now), { was, now });
  check(`версия сохранения ${v} стала ${w}, как в правилах`, w[0] === STATE_V && w[0] >= v[0] && w[1] >= v[1], { v, w, STATE_V });
  const go = await n.evaluate(() => {
    const s = __mmd.ctx.sim, t = s.state, h = s.level.hills.filter(q => q.crest);
    const crest = h.length > 0 && h.every(q => s.relayAt(q.crest).crest);
    t.store.mana = t.store.max = 99;
    const cast = s.act({ do: 'cast', spell: 'meteor', at: t.enemies[0] ?? { x: 24, z: 30 } }).ok, to = t.wave + 4;
    t.points += 2000;
    const mast = h.some(q => s.act({ do: 'relay', cell: q.crest }).ok), seen = new Set();
    // замок не падает, поэтому застрявших у стены через полторы минуты убираем сами
    for (let k = 0; k < 20000 && t.phase !== 'over' && t.wave < to; k++) { if (t.phase === 'wave' && t.stats.reports.at(-1).seconds > 90 && !t.queue.length) for (const e of t.enemies) e.hp = 0; if (t.phase === 'calm') s.act({ do: 'wave' }); t.castle.hp = Math.max(t.castle.hp, 60); s.step(); for (const e of t.enemies) seen.add(e.kind); }
    for (let k = 0; k < 90; k++) __mmd.tick(1 / 30);
    return { crest, cast, mast, wave: t.wave, to, kinds: [...seen], phase: t.phase, hp: t.castle.hp, left: t.enemies.slice(0, 4).map(e => [e.kind, e.layer, e.act, Math.round(e.hp), +e.x.toFixed(1), +e.z.toFixed(1), e.prey]) };
  });
  check('утёсы получили темя, призма на него встаёт', go.crest && go.mast, go);
  check('заклинание работает', go.cast, go);
  check(`доиграно до волны ${go.wave}, пришли новые враги: ${go.kinds.join(', ')}`, go.wave === go.to && go.kinds.some(k => !['infantry', 'pack', 'armor'].includes(k)), go);
  check('ошибок нет', !err.length, err);
} catch (e) { check('сбой', false, e.message.slice(0, 500)); } finally { await b?.close(); s.close(); s.closeAllConnections(); free(); }
process.exitCode = bad ? 1 : 0;
