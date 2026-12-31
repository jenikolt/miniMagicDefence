// Полная партия настоящими нажатиями: карта, постройка, призма, луч протягиванием и кнопкой, источник, пауза, перезагрузка посреди волны, падение, та же карта.
// node qa/play.mjs — компьютер и телефон одновременно; --size=390x844 [--touch] — один размер
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { bundle } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => (([, k, v]) => [k, v ?? '1'])(s.match(/^--([^=]+)=?(.+)?$/)))),
  code = await bundle({ minify: true });
mkdirSync('qa/shots', { recursive: true });
let bad = 0;
async function game(size, touch) {
  const [width, height] = size.split('x').map(Number), free = await slot(), out = [];
  const check = (n, ok, x = '') => (out.push(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : x}`), ok || bad++);
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
    const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 3 : 1, hasTouch: touch, isMobile: touch }), p = await c.newPage(), err = [];
    p.on('pageerror', e => err.push(e.stack?.slice(0, 300)));
    p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 300)));
    await attach(p, code);
    const boot = async () => { await p.goto('http://qa.local/?qa'); await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 }); await p.evaluate(() => { Math.random = () => 11e-6; }); },
      tick = s => p.evaluate(s => { for (let i = 0; i < s * 30; i++) __mmd.tick(1 / 30); }, s),
      hit = async (x, y) => { touch ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y); await tick(0.25); },
      press = async sel => { const q = await p.locator(sel).first().boundingBox({ timeout: 4000 }); await hit(q.x + q.width / 2, q.y + q.height / 2); },
      get = f => p.evaluate(`(()=>{const P=__mmd,c=P.ctx,s=c.sim,t=s.state,pl=P.game.play;return (${f})})()`),
      at = q => p.evaluate(q => { const s = __mmd.stage, e = __mmd.ctx.entities, v = 'tower' in q ? e.muzzle(q.tower) : 'crystal' in q ? e.crystal(q.crystal) : { x: q.x + 0.5, y: s.level.layers.height[q.z * s.level.size + q.x] * 0.7, z: q.z + 0.5 }; return s.project(v.x, v.y, v.z); }, q),
      snap = async n => { await p.evaluate(() => __mmd.step()); await p.screenshot({ path: `qa/shots/play-${width}-${n}.png` }); },
      /** Свободное место, которое видно и не закрыто панелями. */
      spot = () => p.evaluate(() => { const P = __mmd, s = P.ctx.sim, l = s.level, m = l.castle; return l.hills.flatMap(h => h.slots).filter(q => !s.state.towers.some(t => t.cell.x === q.x && t.cell.z === q.z)).map(q => ({ q, v: P.stage.project(q.x + 0.5, l.layers.height[q.z * l.size + q.x] * 0.7, q.z + 0.5), d: Math.hypot(q.x - m.x, q.z - m.z) })).filter(o => o.v.x > 20 && o.v.x < innerWidth - 20 && document.elementFromPoint(o.v.x, o.v.y)?.id === 'scene').sort((a, b) => a.d - b.d)[0]?.v; }),
      build = async kind => { const n = await get('t.towers.length'); await press(`.t-${kind}`); const v = await spot(); await hit(v.x, v.y); if (touch) await press('#place'); if (await get('!!pl.tool')) await p.evaluate(() => __mmd.game.play.cancel()); await tick(0.7); return (await get('t.towers.length')) === n + 1; },
      drag = async (u, v) => {
        if (!touch) { await p.mouse.move(u.x, u.y); await p.mouse.down(); await p.mouse.move((u.x + v.x) / 2, (u.y + v.y) / 2, { steps: 4 }); await p.mouse.move(v.x, v.y, { steps: 4 }); await snap('beam'); await p.mouse.up(); }
        else { const d = await c.newCDPSession(p), send = (type, q) => d.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y }] : [] }); await send('touchStart', u); for (let i = 1; i <= 6; i++) await send('touchMove', { x: u.x + ((v.x - u.x) * i) / 6, y: u.y + ((v.y - u.y) * i) / 6 }); await snap('beam'); await send('touchEnd'); }
        await tick(0.2);
      };
    await boot();
    await snap('title');
    // обучение считаем пройденным: играем на обычной карте с утёсом
    await p.evaluate(() => { localStorage.setItem('mmd:taught', '1'); localStorage.setItem('mmd:known', '["ray","gale","depth","spells"]'); });
    await press('#starts .main');
    await snap('chooser');
    await press('.box.map .main');
    check('партия начинается с карточки карты', await get("document.body.classList.contains('started')&&t.phase==='calm'"));
    check('Искра построена', await build('spark'));
    check('свободный кристалл подхватил башню', await get('t.crystals.some(q=>q.tower===t.towers[0].id)'));
    const sold = await build('frost');
    check('Стужа построена', sold);
    await snap('built');
    // луч протягиванием: от кристалла первой башни ко второй
    const [t1, t2, g] = await get('[t.towers[0].id,t.towers[1].id,t.crystals.find(q=>q.tower===t.towers[0].id).id]');
    await drag(await at({ crystal: g }), await at({ tower: t2 }));
    check('луч переставлен протягиванием', await get(`t.crystals[${g}].tower===${t2}`), JSON.stringify(await get('t.crystals')));
    // луч кнопкой: коснуться башни, «Дать луч»
    const v1 = await at({ tower: t1 });
    await hit(v1.x, v1.y);
    check('башня выбирается касанием', await get(`pl.picked?.id===${t1}`));
    await snap('tower');
    await press('.give');
    check('«Дать луч» возвращает луч', await get(`t.crystals.some(q=>q.tower===${t1})`));
    await p.evaluate(() => __mmd.game.play.select(null));
    await p.evaluate(() => { __mmd.ctx.sim.state.points += 2000; });
    // призма: выбрать карточку, коснуться клетки, увидеть обещание, поставить, разделить луч
    const mast = await p.evaluate(() => {
      const P = __mmd, s = P.ctx.sim, l = s.level, m = l.castle, S = l.size;
      let best = null;
      for (let i = 0; i < S * S; i++) {
        const cell = { x: i % S, z: (i / S) | 0 }, d = Math.hypot(cell.x - m.x, cell.z - m.z);
        if (l.layers.build[i] !== 1 || d > 9 || !s.can({ do: 'relay', cell }).ok) continue;
        const v = P.stage.project(cell.x + 0.5, 0, cell.z + 0.5), n = s.relayAt(cell).feeds.length;
        if (v.x < 30 || v.x > innerWidth - 30 || document.elementFromPoint(v.x, v.y)?.id !== 'scene' || v.y > innerHeight * 0.68) continue;
        if (!best || n > best.n) best = { v, n };
      }
      return best;
    });
    await press('.t-relay');
    await hit(mast.v.x, mast.v.y);
    await snap('prism');
    if (touch) await press('#place');
    check('призма построена', await get('t.relays.length===1'));
    if (await get('t.relays.length')) {
      const v = await at({ tower: await get('t.relays[0].id') });
      await tick(0.7);
      await hit(v.x, v.y);
      check('призма выбирается касанием', await get('!!pl.mast'));
      await press('.give');
      await tick(1.5);
      check('луч разделён между башнями', await get('t.crystals.some(q=>q.tower===t.relays[0].id)&&t.relays[0].feeds.length>0'), JSON.stringify(await get('t.relays')));
      await snap('split');
    }
    await p.evaluate(() => { __mmd.game.play.select(null); const s = __mmd.ctx.sim; s.act({ do: 'aim', crystal: 0, tower: s.state.towers[0].id }); });
    await press('#h-mana');
    await snap('castle');
    const [lv, n0] = await get('[t.source.level,t.crystals.length]');
    await press('#c-source');
    await press('#c-crystal');
    check('источник усилен, кристалл куплен', await get(`t.source.level===${lv + 1}&&t.crystals.length===${n0 + 1}`));
    await p.evaluate(() => __mmd.game.play.select(null));
    await tick(0.2);
    await press('#go');
    await tick(12);
    check('волна идёт', await get("t.phase==='wave'&&t.enemies.length>0"));
    await snap('wave');
    // развилка: второй уровень кнопкой, путь — своей карточкой, выбор меняет имя и выстрел
    await p.evaluate(() => { __mmd.ctx.sim.state.points += 3000; __mmd.stage.look(__mmd.ctx.sim.level.castle.x + 0.5, __mmd.ctx.sim.level.castle.z + 0.5, 1); });
    await tick(0.2);
    await p.evaluate(id => __mmd.game.play.select({ tower: id }), t1);
    await tick(0.2);
    check('на первом уровне развилки нет', !(await p.locator('#tray .path').count()));
    await press('#tray .up');
    await tick(0.6);
    const ways = await p.evaluate(() => [...document.querySelectorAll('#tray .path')].map(e => { const q = e.getBoundingClientRect(); return { t: e.innerText.replace(/\n+/g, ' | '), in: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.width >= 44, cut: [...e.children].some(c => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).display !== 'inline') }; }));
    check('два пути с ценой и пояснением, целиком на экране', ways.length === 2 && ways.every(w => w.in && !w.cut && /очк/.test(w.t) && /Против/.test(w.t)), JSON.stringify(ways));
    await snap('fork');
    if (!touch) {
      await p.keyboard.press('u');
      await tick(0.1);
      check('U на развилке сама не выбирает, а просит выбрать', (await get(`pl.tower(${t1}).level===2`)) && /путь/.test(await p.evaluate(() => document.querySelector('#toast').textContent)));
      await p.keyboard.press('c');
    } else await press('#tray .path[data-path=b]');
    await tick(0.7);
    check('путь выбран, назад дороги нет', (await get(`pl.tower(${t1}).path==='b'&&pl.tower(${t1}).level===3`)) && !(await p.locator('#tray .path').count()));
    check('имя пути в карточке', /·/.test(await p.evaluate(() => document.querySelector('#tray h3').textContent)));
    await snap('path');
    await p.evaluate(() => __mmd.game.play.select(null));
    // вожак: здоровье в шапке, касание подводит камеру; замах и провалившаяся башня видны
    await p.evaluate(id => { const s = __mmd.ctx.sim.state, e = s.enemies[0], m = __mmd.ctx.sim.level.castle; s.enemies.push({ ...e, id: s.nextId++, kind: 'warlord', x: m.x - 11, z: m.z + 11, hp: 900, maxHp: 1000, trick: 0.05, prey: null });
      // трубить есть кому: рядом войско
      for (let i = 0; i < 6; i++) s.enemies.push({ ...e, id: s.nextId++, kind: 'infantry', x: m.x - 11 + (i % 3), z: m.z + 12 + (i >> 1) * 0.5, prey: null });
      s.towers.find(t => t.id === id).numb = 3; }, t1);
    await tick(0.7);
    check('вожак в шапке, замах мигает', await p.evaluate(() => { const b = document.querySelector('.lord'); const q = b?.getBoundingClientRect(); return !!b && b.classList.contains('omen') && q.right <= innerWidth && b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }), JSON.stringify(await get("t.enemies.filter(e=>e.kind==='warlord')")));
    check('у молчащей башни метка', !!(await p.locator('.mark.numb').count()));
    await snap('boss');
    await press('.lord');
    check('касание вожака подводит к нему камеру', await p.evaluate(() => { const P = __mmd, e = P.ctx.sim.state.enemies.find(e => e.kind === 'warlord'), v = P.stage.project(e.x, 0.6, e.z); return v.x > 20 && v.x < innerWidth - 20 && v.y > 60 && v.y < innerHeight - 100; }));
    await p.evaluate(() => { const s = __mmd.ctx.sim.state, m = __mmd.ctx.sim.level.castle; s.enemies = s.enemies.filter(e => e.kind !== 'warlord').slice(0, -6); __mmd.stage.look(m.x + 0.5, m.z + 0.5, 1); });
    await tick(0.3);
    // цены заклинаний видны целиком при любой карточке
    if (!touch) {
      const fit = await p.evaluate(() => { const P = __mmd, s = P.ctx.sim.state, out = []; for (const t of s.towers.slice(0, 6)) { P.game.play.select({ tower: t.id }); P.step(1 / 30, 3); for (const q of document.querySelectorAll('#spells .card small')) if (q.offsetParent && q.getBoundingClientRect().right > q.closest('.card').getBoundingClientRect().right - 2) out.push(q.textContent); } P.game.play.select(null); return out; });
      check('цены заклинаний не обрезаны', !fit.length, fit);
    }
    check('вожака нет — полоска ушла', !(await p.locator('.lord').count()));
    // заклинания: пальцем через полку, мышью с сетки, клавишей; цена, отказ, перезарядка, отмена
    await p.evaluate(() => { const s = __mmd.ctx.sim.state; s.store.mana = s.store.max = 200; s.castle.hp = s.castle.maxHp; });
    await tick(0.2);
    const spell = async k => { if (touch) { await press('.t-spells'); await snap('book'); await press(`#tray .s-${k}`); } else await press(`#spells .s-${k}`); },
      foe = () => p.evaluate(() => { const P = __mmd; return P.ctx.sim.state.enemies.map(e => P.stage.project(e.x, 0, e.z)).concat([{ x: innerWidth / 2, y: innerHeight * 0.45 }]).find(v => v.x > 20 && v.x < innerWidth - 20 && document.elementFromPoint(v.x, v.y)?.id === 'scene'); });
    check('цена заклинания видна', /\d+ маны/.test(await p.evaluate(() => document.querySelector('#spells .s-meteor small').textContent)));
    await spell('meteor');
    check('метеор в руке', await get("pl.spell==='meteor'"));
    let v = await foe();
    if (!touch) { await p.mouse.move(v.x, v.y); await tick(0.1); }
    await snap('aim');
    await hit(v.x, v.y);
    check('метеор летит, мана списана', await get('t.meteors.length===1&&t.store.mana<200&&t.stats.casts.meteor===1&&!pl.spell'), await get('[t.meteors.length,t.store.mana,pl.spell]'));
    await spell('meteor');
    check('второй раз сразу нельзя, и игра говорит почему', (await get('!pl.spell')) && /готово|с$/.test(await p.evaluate(() => document.querySelector('#toast').textContent)), await p.evaluate(() => document.querySelector('#toast').textContent));
    if (touch && (await get('pl.book'))) await press('#tray .shut');
    await spell('dome');
    v = await at({ tower: t1 });
    await hit(v.x, v.y);
    check('купол встал над башней', await get(`t.domes.length===1&&(o=>Math.hypot(o.cell.x+.5-t.domes[0].x,o.cell.z+.5-t.domes[0].z)<.1)(t.towers.find(q=>q.id===${t1}))`), await get('t.domes'));
    await spell('tide');
    await press('#cast');
    check('прилив по кнопке', await get('t.tide>0'));
    if (!touch) { await p.keyboard.press('e'); await tick(0.1); check('клавиша берёт дрожь', await get("pl.spell==='quake'")); await p.keyboard.press('Escape'); }
    else { await spell('quake'); await press('#tray .no'); }
    check('заклинание отменяется', await get('!pl.spell&&!t.stats.casts.quake'));
    await snap('magic');
    const small = await p.evaluate(() => [...document.querySelectorAll('.hud button')].filter(b => b.offsetWidth && !b.disabled && b.id !== 'skip').map(b => [b.className || b.id || b.title, b.offsetWidth, b.offsetHeight]).filter(q => q[1] < 44 || q[2] < 44));
    check('кнопки не меньше 44', !small.length, JSON.stringify(small));
    await press('nav button:nth-child(1)');
    const e0 = await get('t.tick');
    await tick(1);
    check('пауза останавливает правила', (await get('t.tick')) === e0);
    check('на паузе можно строить', await build('flame'));
    await press('nav button:nth-child(1)');
    // настоящая перезагрузка посреди волны
    await p.evaluate(() => dispatchEvent(new Event('pagehide')));
    const was = await get('[t.wave,t.towers.length,t.enemies.length]');
    await boot();
    await press('#starts .main');
    check('продолжение после перезагрузки посреди волны', JSON.stringify(await get('[t.wave,t.towers.length,t.enemies.length]')) === JSON.stringify(was), JSON.stringify(await get('[t.wave,t.towers.length,t.enemies.length]')) + ' вместо ' + was);
    check('после возвращения игра ждёт на паузе', await get('c.run.paused'));
    await press('nav button:nth-child(1)');
    await press('nav button:nth-child(3)');
    check('меню открыто, правила стоят', await get("!!document.querySelector('.box.menu')&&(P.tick(.03),c.run.paused)"));
    await snap('menu');
    await press('.box.menu .main');
    // отпускаем оборону: замок падает
    await p.evaluate(() => { const s = __mmd.ctx.sim.state; s.castle.hp = 1; });
    for (let i = 0; i < 60 && (await get("t.phase!=='over'")); i++) { await p.evaluate(() => { const s = __mmd.ctx.sim; if (s.state.phase === 'calm') s.act({ do: 'wave' }); s.state.castle.hp = Math.min(s.state.castle.hp, 1); s.state.towers.length = 0; }); await tick(4); }
    check('замок пал', await get("t.phase==='over'"));
    await tick(2);
    await snap('fall');
    await tick(5);
    await snap('end');
    check('итог показан', await get("!!document.querySelector('.box.end')"));
    await press('.box.end .acts button:nth-child(2)');
    check('та же карта начата заново', await get("t.phase==='calm'&&t.wave===0&&s.level.seed===12&&!s.level.mission.lesson"), String(await get('s.level.seed')));
    check('ошибок нет', !err.length, err.join('\n'));
  } catch (e) {
    check('сбой', false, e.message.slice(0, 600));
  } finally {
    await b?.close();
    free();
  }
  console.log(`${size}${touch ? ' касания' : ' мышь'}\n${out.join('\n')}`);
}
await Promise.all(a.size ? [game(a.size, !!a.touch)] : [game('1280x720', false), game('390x844', true)]);
process.exitCode = bad ? 1 : 0;
