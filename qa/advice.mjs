// Советы можно прочесть и выполнить: новый враг представлен даже при невыполненном уроке, совет висит не меньше двух секунд, отчёт не переезжает в новую волну,
// с заклинанием в руке подсвеченное нажимается, под окном клавиши боя молчат и Esc закрывает окно. node qa/advice.mjs [--seeds=60,64,66]
import { chromium } from 'playwright-core';
import { bundle } from '../tools/bundle.mjs';
import { attach } from '../tools/page.mjs';
const seeds = (process.argv.find(a => a.startsWith('--seeds='))?.slice(8) ?? '60,64,66').split(',').map(Number),
  { js, css } = await bundle({}), b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
const lives = [];
const ok = (t, v, more = '') => { if (!v) bad++; console.log(`${v ? '✓' : '✗'} ${t} ${v ? '' : more}`); };
const open = async () => {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => ok('без ошибок', false, e.message));
  await attach(p, { js, css });
  await p.goto('http://qa.local/?qa');
  await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 });
  return p;
};
try {
  await Promise.all(seeds.map(async seed => {
    const p = await open(), r = await p.evaluate(seed => {
      const P = __mmd, goal = document.querySelector('#goal'), met = {}, lives = [], late = [];
      P.game.begin(seed);
      const s = () => P.ctx.sim.state, pl = P.game.play;
      let was = '', from = 0, acted = 0, t = 0, calm = 0, wave = 0, pause = 0;
      for (let k = 0; k < 30 * 60 * 14 && s().wave < 10 && s().phase !== 'over'; k++) {
        P.tick(1 / 30);
        t += 1 / 30;
        if (k % 3) continue;
        const a = goal.hidden ? '' : goal.querySelector('b').textContent;
        if (s().phase === 'wave' && s().wave !== wave) { wave = s().wave; calm = t; }
        if (s().phase === 'wave' && t - calm > 0.3 && t - calm < 5 && /отбита/.test(a)) late.push(a);
        if (s().phase === 'calm' && /^Новый враг/.test(a)) met[a] = (met[a] ?? 0) + 0.1;
        if (a !== was) {
          // совет, который исчез сам: игрок ничего не делал, волна не сменилась
          if (was && !/отбита|Новый враг|Враги идут|Всё готово|Пауза/.test(was) && acted === pl.acted + '|' + s().phase) lives.push([+(t - from).toFixed(1), was, a]);
          was = a;
          from = t;
          acted = pl.acted + '|' + s().phase;
        }
        // неторопливый игрок: раз в пять секунд делает то, что советует hint, но призму не ставит
        if ((pause -= 0.1) <= 0) {
          pause = 5;
          if (s().phase === 'wave' || s().calm === null || s().calm < 5) for (let i = 0; i < (s().phase === 'calm' ? 6 : 1); i++) {
            const free = P.ctx.sim.level.hills.flatMap(h => h.slots).filter(c => P.ctx.sim.can({ do: 'build', kind: 'spark', cell: c }).ok && P.ctx.sim.route(c)?.length === 0);
            const kind = ['spark', 'flame', 'frost'][s().towers.length % 3], hungry = s().towers.filter(q => !s().crystals.some(c => c.tower === q.id)).sort((x, y) => pl.need(y) - pl.need(x))[0];
            if (s().phase === 'calm' && free.length && s().points > 150) pl.do({ do: 'build', kind, cell: free[0] });
            else if (s().phase === 'calm' && s().towers.length) pl.do({ do: 'upgrade', tower: s().towers[(k / 3 | 0) % s().towers.length].id });
            else if (hungry && pl.need(hungry) > 0.5) pl.do({ do: 'aim', crystal: (k / 3 | 0) % s().crystals.length, tower: hungry.id });
          }
          if (s().calm === null && s().phase === 'calm') pl.do({ do: 'wave' });
        }
        s().castle.hp = Math.max(s().castle.hp, 60);
      }
      return { wave: s().wave, met, lives, late, prism: !!P.ctx.sim.level.hills.some(h => h.crest) };
    }, seed);
    lives.push(...r.lives);
    ok(`карта ${seed}: четыре новых врага до 9-й волны представлены не меньше 5 с (до волны ${r.wave})`, ['стая', 'панцирники', 'летуны', 'землекопы'].every(n => r.met['Новый враг: ' + n] > 5), JSON.stringify(r.met));
    ok(`карта ${seed}: отчёт не всплывает в следующей волне`, !r.late.length, r.late[0]);
    await p.close();
  }));
  const short = lives.filter(l => l[0] < 2);
  ok(`советов, исчезнувших раньше 2 с, не больше десятой доли: ${short.length} из ${lives.length}`, short.length <= lives.length / 10, JSON.stringify(short.slice(0, 8)));
  const p = await open(), get = f => p.evaluate(f), key = k => p.keyboard.press(k);
  await get(() => { __mmd.game.begin(5); const s = __mmd.ctx.sim, st = s.state; st.points = 1000; for (const c of s.level.hills.flatMap(h => h.slots).slice(0, 4)) s.act({ do: 'build', kind: 'spark', cell: c }); s.act({ do: 'wave' }); __mmd.step(1 / 30, 60); st.store.mana = st.store.max; __mmd.game.play.pickSpell('tide'); __mmd.step(1 / 30, 5); });
  ok('прилив в руке', await get(() => __mmd.game.play.spell === 'tide'));
  ok('на башню с заклинанием в руке не зовём', await get(() => ![...document.querySelectorAll('.mark.point')].length));
  await get(() => { __mmd.ctx.sim.state.store.mana = 3; __mmd.step(1 / 30, 5); });
  ok('мана ушла — заклинание отпущено', await get(() => __mmd.game.play.spell === null));
  await get(() => { __mmd.game.begin(5); __mmd.step(1 / 30, 5); });
  const menu = () => p.locator('nav button').last().click();
  await menu();
  await key('n'); await key('1');
  ok('под окном клавиши боя молчат', await get(() => __mmd.ctx.sim.state.wave === 0 && !__mmd.game.play.tool));
  await p.locator('.box.menu button', { hasText: 'Как играть' }).click();
  const q = await p.locator('.box.help > button').boundingBox(), x = await p.locator('.box.help .x').boundingBox();
  ok('«Понятно» и крестик на экране', q.y + q.height < 720 && x.y > 0, JSON.stringify([q, x]));
  await key('Escape');
  ok('Esc закрывает верхнее окно', await get(() => !document.querySelector('.box.help') && !!document.querySelector('.box.menu')));
  await key('Escape');
  ok('Esc закрывает меню', await get(() => !document.querySelector('.box')));
  await key('n');
  ok('без окна клавиши играют', await get(() => { __mmd.step(1 / 30, 3); return __mmd.ctx.sim.state.wave === 1; }));
} catch (e) { ok('сбой', false, e.message.slice(0, 400)); } finally { await b.close(); }
console.log(bad ? `НЕ ПРОШЛО: ${bad}` : '✓ советы в порядке');
process.exitCode = bad ? 1 : 0;
