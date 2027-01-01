// Кочующий замок настоящими нажатиями: выбор режима, «Взлёт», приказ лететь, остановка, волна в полёте, перезагрузка на лету, лёд, свои партии и рекорды. node qa/fly-play.mjs [--size=390x844 --touch]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (([, k, v]) => [k, v ?? '1'])(s.match(/^--([^=]+)=?(.+)?$/)))), code = await bundle({ minify: true });
mkdirSync('qa/shots', { recursive: true });
let bad = 0;
async function game(size, touch) {
  const [width, height] = size.split('x').map(Number), free = await slot(), out = [], err = [];
  const check = (n, ok, x = '') => (out.push(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
    const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 3 : 1, hasTouch: touch, isMobile: touch }), p = await c.newPage();
    p.on('pageerror', e => err.push(e.stack?.slice(0, 300)));
    p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 300)));
    await attach(p, code);
    const boot = async () => { await p.goto('http://qa.local/?qa'); await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 }); await p.evaluate(() => { Math.random = () => 11e-6; }); },
      tick = s => p.evaluate(async s => { for (let i = 0; i < s * 30; i++) { __mmd.tick(1 / 30); if (i % 60 === 59) await new Promise(r => setTimeout(r)); } }, s),
      hit = async (x, y) => { touch ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y); await tick(0.25); },
      press = async sel => { const q = await p.locator(sel).first().boundingBox({ timeout: 4000 }); await hit(q.x + q.width / 2, q.y + q.height / 2); },
      get = f => p.evaluate(`(()=>{const P=__mmd,c=P.ctx,s=c.sim,t=s.state,pl=P.game.play;return (${f})})()`),
      snap = async n => { await p.evaluate(() => __mmd.step()); await p.screenshot({ path: `qa/shots/fly-${width}-${n}.png` }); },
      goal = () => p.evaluate(() => document.querySelector('#goal').innerText),
      /** Открытое место экрана в стороне от замка, куда он может долететь. */
      far = k => p.evaluate(k => { const P = __mmd, s = P.ctx.sim, r = s.state.roam; for (let d = 9; d > 4; d -= 0.5) for (let i = 0; i < 16; i++) { const g = k + i * 0.39, x = r.x + Math.sin(g) * d, z = r.z + Math.cos(g) * d, b = s.berth({ x, z }); if (!b || Math.hypot(b.x - x, b.z - z) > 0.1) continue; const y = s.level.layers.height[(z | 0) * s.level.size + (x | 0)] * 0.7, v = P.stage.project(x, y, z); if (v.x > 30 && v.x < innerWidth - 30 && v.y > 150 && v.y < innerHeight * 0.7 && document.elementFromPoint(v.x, v.y)?.id === 'scene' && !P.game.play.onCastle(v.x, v.y) && !s.state.towers.some(t => { const m = P.ctx.entities.muzzle(t.id), q = P.stage.project(m.x, m.y - 0.9, m.z); return Math.hypot(q.x - v.x, q.y - v.y) < 70; })) return { ...v, wx: x, wz: z }; } return null; }, k);
    await boot();
    await p.evaluate(() => { localStorage.setItem('mmd:taught', '1'); localStorage.setItem('mmd:known', '["ray","gale","depth","spells"]'); });
    await press('#starts .main');
    await snap('1-chooser');
    await press('.modes .mode:nth-child(2)');
    await snap('2-chooser');
    check('режим выбран', await p.evaluate(() => document.querySelector('.modes .mode:nth-child(2)').getAttribute('aria-checked') === 'true'));
    await press('.box.map .acts .main');
    check('началась партия кочующего замка', await get("!!t.roam&&t.roam.since===null&&document.body.classList.contains('started')"));
    await tick(0.5);
    check('сказано, что замок умеет летать', /летать/.test(await goal()), await goal());
    await snap('3-start');
    await p.evaluate(() => { const s = __mmd.ctx.sim, m = s.level.castle; s.state.points = 9000; s.level.hills.flatMap(h => h.slots).filter(q => s.route(q)).sort((a, z) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(z.x - m.x, z.z - m.z)).slice(0, 8).forEach((cell, i) => s.act({ do: 'build', kind: ['spark', 'flame', 'frost', 'gale'][i % 4], cell })); });
    await tick(0.6);
    const keep = async () => { const q = await p.evaluate(() => { const c = __mmd.ctx.entities.castle(); return __mmd.stage.project(c.x + 1, c.y + 0.3, c.z + 1); }); await hit(q.x, q.y); };
    await keep();
    check('касание замка открывает карточку', await get("pl.sel==='castle'"));
    await snap('4-panel');
    const pay = await get('t.points');
    await tick(9);
    await press('#c-rise');
    check('«Взлёт» куплен', (await get('t.roam.since!==null')) && (await get('t.points')) === pay - 900, await get('t.points'));
    await tick(1.5);
    check('сразу после взлёта сказано, что войско приспособится', /приспосаблива/.test(await goal()), await goal());
    await snap('5-rise');
    await tick(3.5);
    // приказ касанием замка и места
    await keep();
    check('летящий замок выбирается', await get('pl.helm'));
    let to = await far(0.5);
    if (!touch) { await p.mouse.move(to.x, to.y); await tick(0.1); }
    await snap('6-helm');
    await hit(to.x, to.y);
    check('замок полетел, куда указали', await get(`!!t.roam.to&&Math.hypot(t.roam.to.x-${to.wx},t.roam.to.z-${to.wz})<1.2`), { to, got: await get('t.roam.to') });
    check('карточка закрылась, полка снова видна', await get('pl.sel===null'));
    await tick(3);
    await snap('7-fly');
    // остановка из кнопки у кристаллов
    await press('#helm');
    await press('#c-rise');
    check('«Остановить» останавливает', await get('t.roam.to===null'));
    await p.evaluate(() => __mmd.game.play.select(null));
    await tick(0.3);
    // волна в полёте; подсказка о войске — в следующем затишье
    await press('#go');
    check('волна началась', await get("t.phase==='wave'"));
    if (!touch) await p.keyboard.press('KeyG'); else await press('#helm');
    check('замок выбран из боя', await get('pl.helm'));
    to = await far(3);
    await hit(to.x, to.y);
    await tick(2);
    const was = await get('({x:t.roam.x,z:t.roam.z,to:t.roam.to,tick:t.tick,shield:t.roam.shield})');
    check('летит во время волны', !!was.to);
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await p.waitForTimeout(300);
    await boot();
    check('заставка предлагает продолжить', await p.evaluate(() => /Продолжить/.test(document.querySelector('#starts').innerText)));
    await press('#starts button');
    const now = await get('({x:t.roam?.x,z:t.roam?.z,to:t.roam?.to,tick:t.tick,shield:t.roam?.shield})');
    // пауза ставится в первом же кадре: один шаг правил успевает пройти
    check('партия продолжилась с того же мига, в полёте', now.tick - was.tick <= 1 && Math.hypot(now.x - was.x, now.z - was.z) < 0.045 && JSON.stringify(now.to) === JSON.stringify(was.to), { was, now });
    await snap('8-resumed');
    check('замок нарисован там, где летит', await get('Math.hypot(c.entities.castle().x-t.roam.x,c.entities.castle().z-t.roam.z)<0.3&&c.entities.castle().y>1.5'), await get('c.entities.castle()'));
    await p.keyboard.press('Space');
    await p.evaluate(() => { const s = __mmd.ctx.sim.state; for (const e of s.enemies) e.hp = 1; s.queue.length = 0; for (const e of s.enemies) { e.x = s.towers[0].cell.x; e.z = s.towers[0].cell.z + 2; } });
    for (let i = 0; i < 20 && (await get("t.phase!=='calm'")); i++) await tick(3);
    await tick(3.5);
    check('в затишье сказано, что войско перестраивается', /приспосаблива/.test(await goal()), await goal());
    await snap('9-notice');
    // поздняя партия: восемь кристаллов, замок за краем экрана
    await p.evaluate(() => { const P = __mmd, s = P.ctx.sim; s.state.points = 1e6; while (s.can({ do: 'crystal' }).ok) s.act({ do: 'crystal' }); P.game.play.select(null); const r = s.state.roam; P.stage.look(r.x > 24 ? 6 : 42, r.z > 24 ? 6 : 42, 0); });
    await tick(0.6);
    for (const w of !touch ? [width] : height > width ? [width, 360] : [width, 667]) {
      await p.setViewportSize({ width: w, height });
      await tick(0.4);
      const fit = await p.evaluate(() => { const box = q => document.querySelector(q).getBoundingClientRect(), h = box('#helm'), i = box('#helm .ico'), m = box('#rally'); return { gems: document.querySelectorAll('#gems .gem').length, right: Math.max(...[...document.querySelectorAll('footer *')].map(e => e.getBoundingClientRect().right)), left: Math.min(...[...document.querySelectorAll('#gems .gem')].map(e => e.getBoundingClientRect().left)), gem: Math.min(...[...document.querySelectorAll('#gems .gem')].map(e => e.getBoundingClientRect().width)), helm: h.width, rally: m.width, apart: h.left - m.right, ico: i.width, menu: Math.max(...[...document.querySelectorAll('header button')].map(e => e.getBoundingClientRect().right)), hit: !!document.elementFromPoint(h.x + h.width / 2, h.y + h.height / 2)?.closest('#helm') }; });
      check(`восемь кристаллов: панель и кнопка полёта помещаются при ширине ${w}`, fit.gems === 8 && fit.right <= w + 1 && fit.left >= 0 && fit.gem >= (w < 380 ? 41 : 44) && fit.menu <= w + 1 && fit.rally >= 44 && fit.apart >= 4 && fit.helm >= 44 && fit.ico >= 20 && fit.hit, fit);
      await snap('10-late-' + w);
    }
    await p.setViewportSize({ width, height });
    check('за краем экрана на замок показывает метка', await p.evaluate(() => !!document.querySelector('.mark.home.off')));
    await press('#helm');
    await tick(1.5);
    const home = await get('c.stage.project(c.entities.castle().x,c.entities.castle().y+1,c.entities.castle().z)');
    check('кнопка полёта подводит камеру к замку', home.x > 30 && home.x < width - 30 && home.y > 60 && home.y < height * 0.75, home);
    const cut = await p.evaluate(() => { const t = document.querySelector('#tray').getBoundingClientRect(); return [...document.querySelectorAll('#tray *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > t.right + 1 || e.scrollWidth > e.clientWidth + 2 && e.clientWidth); }).map(e => e.id || e.className || e.innerText); });
    check('карточка замка в полёте не обрезана', !cut.length, cut);
    await snap('11-home');
    // лучи к врагам одной кнопкой: враги у дальней башни, все лучи смотрят в другую сторону
    await p.evaluate(() => { const P = __mmd, s = P.ctx.sim, t = s.state.towers; P.game.play.select(null); s.act({ do: 'wave' }); for (let i = 0; i < 300 && s.state.enemies.length < 4; i++) s.step(); const far = t.filter(q => s.route(q.cell)).sort((a, b) => a.cell.x + a.cell.z - b.cell.x - b.cell.z), hot = far.find(q => q.kind !== 'depth'), cold = far.at(-1); for (const c of s.state.crystals) s.act({ do: 'aim', crystal: c.id, tower: cold.id }); for (const e of s.state.enemies) if (e.layer === 'ground') { e.x = hot.cell.x + 1.6; e.z = hot.cell.z + 1.6; } window.hotId = hot.id; });
    await tick(1);
    const before = await get('t.crystals.filter(k=>k.tower===window.hotId).length');
    if (touch) await press('#rally'); else await p.keyboard.press('KeyV');
    await tick(0.3);
    const beams = await get('t.crystals.filter(k=>k.tower===window.hotId).length');
    check('«Лучи к врагам» ведёт лучи к башне, у которой идёт бой', before === 0 && beams > 0, { before, beams });
    await snap('12-rally');
    const again = async () => { await p.evaluate(() => { const s = __mmd.ctx.sim, t = s.state.towers.find(q => q.id !== window.hotId && s.route(q.cell)); for (const c of s.state.crystals) s.act({ do: 'aim', crystal: c.id, tower: t.id }); }); if (touch) await press('#rally'); else await p.keyboard.press('KeyV'); return get('t.crystals.filter(k=>k.tower===window.hotId).length'); };
    const early = await again(), shown = await p.evaluate(() => document.querySelector('#rally b').textContent);
    check('кнопка лучей перезаряжается и показывает секунды', early === 0 && +shown >= 5 && +shown <= 8, { early, shown });
    await p.evaluate(() => { __mmd.ctx.sim.state.tick += 8 * 30; });
    await tick(0.2);
    check('через 8 секунд кнопка лучей снова работает', await again() > 0);
    await press('button[aria-label="Меню"]');
    const slider = await p.evaluate(() => { const i = document.querySelector('#set-rally'), m = i.closest('.box').getBoundingClientRect(), r = i.getBoundingClientRect(), was = i.value; i.value = 20; i.dispatchEvent(new Event('input')); return { was, now: __mmd.ctx.settings.rally, text: i.closest('label').textContent, saved: JSON.parse(localStorage.getItem('mmd:settings')).rally, fits: r.right <= m.right && r.left >= m.left && r.width > 60 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight }; });
    check('ползунок перезарядки лучей: от 8 до 20, запоминается', slider.was === '8' && slider.now === 20 && slider.saved === 20 && slider.text.includes('20 с') && slider.fits, slider);
    await snap('13-settings');
    await p.evaluate(() => __mmd.game.play.select(null));
    // обычная партия на той же карте — отдельная запись
    await p.keyboard.press('Escape');
    const ids = await p.evaluate(async () => { const P = __mmd; P.game.begin(1); await new Promise(r => setTimeout(r, 50)); const s = P.ctx.sim; s.state.stats.built = 1; window.dispatchEvent(new Event('pagehide')); await new Promise(r => setTimeout(r, 300)); return new Promise(ok => { const q = indexedDB.open('mmd', 2); q.onsuccess = () => { const d = q.result, n = [...d.objectStoreNames]; if (!n.length) return ok(n); const r = d.transaction('games').objectStore('games').getAllKeys(); r.onsuccess = () => ok(r.result); }; }); });
    check('у режимов свои партии', ids.some(k => String(k).endsWith('-k')) && ids.some(k => !String(k).endsWith('-k')), ids);
    check('ошибок нет', !err.length, err);
  } catch (e) { bad++; out.push('  ✗ ' + e.stack.slice(0, 500), ...err); } finally { await b?.close(); free(); }
  console.log(size, touch ? 'касания' : 'мышь', '\n' + out.join('\n'));
}
await Promise.all(a.size ? [game(a.size, !!a.touch)] : [game('1280x720', false), game('390x844', true), game('844x390', true)]);
process.exitCode = bad ? 1 : 0;
