// Файл партии и карты настоящими нажатиями: сохранить, стереть, открыть, доиграть; чужой, битый и слишком новый файл ничего не портят.
// node qa/parcel.mjs — компьютер и телефон одновременно
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
const code = await bundle({ minify: true }), DIR = path.join(ROOT, 'qa/tmp/parcels');
mkdirSync(DIR, { recursive: true });
let bad = 0;
async function run(width, height, touch) {
  const free = await slot(), out = [], err = [], tag = `${DIR}/${width}-`;
  const check = (n, ok, x = '') => (out.push(`  ${ok ? '✓' : '✗'} ${n} ${ok ? '' : JSON.stringify(x)}`), ok || bad++);
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
    const device = async () => {
      const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: touch ? 3 : 1, hasTouch: touch, isMobile: touch, acceptDownloads: true })).newPage();
      p.setDefaultTimeout(6000);
      p.on('pageerror', e => err.push(e.stack?.slice(0, 300)));
      p.on('console', m => m.type() === 'error' && err.push(m.text().slice(0, 300)));
      await attach(p, code);
      const boot = async () => { await p.goto('http://qa.local/?qa'); await p.waitForFunction(() => document.body.dataset.ready && document.querySelector('#starts button'), null, { timeout: 60000 }); };
      await boot();
      const click = async (sel, text) => { const l = text ? p.locator(sel, { hasText: text }).last() : p.locator(sel).last(); await (touch ? l.tap() : l.click()); await p.waitForTimeout(150); };
      return { p, boot, click,
        save: async name => { const w = p.waitForEvent('download'); await click('.box.ask button', 'Скачать'); const d = await w; await d.saveAs(tag + name); return d.suggestedFilename(); },
        open: async (sel, file) => { const w = p.waitForEvent('filechooser'); await click(sel, 'Открыть файл'); await (await w).setFiles(file); await p.waitForTimeout(900); },
        box: () => p.evaluate(() => document.querySelector('.box.ask')?.innerText ?? ''),
        rows: () => p.evaluate(() => ['games', 'maps'].map(k => document.querySelectorAll(`.${k} li`).length).join()),
        look: () => p.evaluate(() => { const s = __mmd.ctx.sim.state; return JSON.stringify([__mmd.ctx.sim.level.seed, s.wave, s.phase, Math.round(s.points), s.enemies.length, s.towers.map(t => t.kind + t.level + t.path)]); }) };
    };
    const A = await device();
    // первое устройство: партия посреди десятой волны, с путями и вожаком
    await A.p.evaluate(() => {
      localStorage.setItem('mmd:taught', '1');
      const P = __mmd; P.game.begin(9);
      const s = P.ctx.sim, t = s.state, m = s.level.castle; t.points = 9000;
      s.level.hills.flatMap(h => h.slots).filter(q => s.route(q)).sort((a, b) => Math.hypot(a.x - m.x, a.z - m.z) - Math.hypot(b.x - m.x, b.z - m.z)).slice(0, 8).forEach((cell, i) => s.act({ do: 'build', kind: ['spark', 'flame', 'frost', 'ray'][i % 4], cell }));
      t.towers.forEach((q, i) => { s.act({ do: 'upgrade', tower: q.id }); if (i < 4) s.act({ do: 'upgrade', tower: q.id, path: i % 2 ? 'a' : 'b' }); });
      for (let k = 0; k < 60000 && !(t.wave === 10 && t.enemies.length > 8); k++) { if (t.phase === 'calm') s.act({ do: 'wave' }); t.castle.hp = Math.max(t.castle.hp, 60); s.step(); }
      P.ctx.flush(); P.tick(1 / 30);
    });
    await A.click('nav button:nth-child(3)');
    const was = await A.look();
    await A.click('.box.menu button', 'Партия файлом');
    const name = await A.save('game.txt');
    check('имя файла понятно: игра и волна', /^oborona-volna-10-9-\d{4}-\d\d-\d\d\.txt$/.test(name), name);
    const raw = readFileSync(tag + 'game.txt', 'utf8');
    check('в файле нет ничего об игроке и устройстве', !/Mozilla|Chrome|userAgent|Windows/i.test(raw) && Object.keys(JSON.parse(raw)).join() === 'game,v,kind,build,level,state', Object.keys(JSON.parse(raw)));
    // второе устройство: чистое
    const B = await device();
    check('на новом устройстве файл открывается с заставки', !!(await B.p.locator('#starts button', { hasText: 'Открыть файл' }).count()));
    await B.open('#starts button', tag + 'game.txt');
    check('партия появилась в списке', (await B.rows()) === '1,0', await B.rows());
    await B.click('.games button', 'Продолжить');
    check('партия та же: волна, башни, пути, враги', (await B.look()) === was, [was, await B.look()]);
    check('партия идёт дальше', await B.p.evaluate(() => { const s = __mmd.ctx.sim, n = s.state.tick; __mmd.ctx.run.paused = false; for (let i = 0; i < 90; i++) s.step(); return s.state.tick > n; }));
    // плохие файлы: понятный отказ, список не меняется
    await B.boot();
    await B.click('#starts button', 'Карты');
    const o = JSON.parse(raw), edit = f => { const q = structuredClone(o); f(q); return JSON.stringify(q); };
    const cases = {
      'не наш': ['{"log":"other"}', /не файл/], 'картинка': [Buffer.from([137, 80, 78, 71, 0, 255, 200]), /не файл/], 'пустой': ['', /не файл/], 'обрезанный': [raw.slice(0, raw.length * 0.6), /повреждён/],
      'слишком новый': [edit(q => (q.state.v = 99)), /новой версии/], 'карта новее': [edit(q => (q.level.version = 99)), /новой версии/],
      'нет слоя': [edit(q => delete q.level.layers.height), /повреждён/], 'слой короче': [edit(q => (q.level.layers.build = 'AAAA')), /повреждён/],
      'неизвестная башня': [edit(q => (q.state.towers[0].kind = '<img src=x onerror=alert(1)>')), /повреждён/], 'башня вне карты': [edit(q => (q.state.towers[0].cell.x = 900)), /повреждён/],
      'число пропало': [edit(q => (q.state.points = null)), /повреждён/], 'нет кристаллов': [edit(q => (q.state.crystals = [])), /повреждён/],
      'неизвестный враг в очереди': [edit(q => q.state.queue.push({ at: 1, kind: 'dragon', gate: 0, power: 1 })), /повреждён/],
    };
    for (const [n, [text, want]] of Object.entries(cases)) {
      writeFileSync(tag + 'bad.txt', text);
      await B.open('.box.library button', tag + 'bad.txt');
      const said = await B.box();
      check(`${n}: отказ словами`, want.test(said), said);
      if (n === 'обрезанный') await B.p.screenshot({ path: `qa/shots/parcel-${width}-bad.png` });
      if (said) await B.click('.box.ask button');
      if ((await B.rows()) !== '1,0') check(`${n}: список цел`, false, await B.rows());
    }
    // своя партия на той же карте: без спроса не заменяем
    writeFileSync(tag + 'early.txt', edit(q => { q.state.wave = 3; }));
    await B.open('.box.library button', tag + 'early.txt');
    check('перед заменой своей партии спрашиваем', /Заменить партию/.test(await B.box()) && /волна 10/.test(await B.box()) && /волна 3/.test(await B.box()), await B.box());
    await B.p.screenshot({ path: `qa/shots/parcel-${width}-ask.png` });
    await B.click('.box.ask button', 'Оставить мою');
    check('отказ оставил свою', /Волна 10/.test(await B.p.locator('.games').innerText()));
    await B.open('.box.library button', tag + 'early.txt');
    await B.click('.box.ask button', 'Взять из файла');
    check('согласие взяло из файла', /Волна 3/.test(await B.p.locator('.games').innerText()) && (await B.rows()) === '1,0', await B.rows());
    // павшая партия файлом: у получателя остаётся карта
    await A.p.evaluate(() => { const t = document.querySelector('.box.menu [data-esc]'); t.click(); __mmd.ctx.run.paused = false; __mmd.ctx.sim.state.castle.hp = 0; for (let i = 0; i < 260; i++) __mmd.tick(1 / 30); });
    await A.click('.box.end button', 'Партия файлом');
    await A.save('over.txt');
    await B.open('.box.library button', tag + 'over.txt');
    check('павшая партия: карта досталась, объяснено', /уже пала/.test(await B.box()) && (await B.rows()) === '1,1', [await B.box(), await B.rows()]);
    await B.click('.box.ask button');
    // карта файлом
    await B.click('.maps .f');
    await B.save('map.txt');
    const C = await device();
    await C.open('#starts button', tag + 'map.txt');
    check('карта файлом: пришла вместе с рекордом', (await C.rows()) === '0,1' && /волна 10/.test(await C.p.locator('.maps').innerText()), await C.p.locator('.box.library').innerText());
    await C.boot();
    await C.click('#starts button', 'Карты');
    check('после перезагрузки всё на месте', (await C.rows()) === '0,1', await C.rows());
    await C.p.screenshot({ path: `qa/shots/parcel-${width}-shelf.png` });
    const said = execFileSync('node', ['qa/parcels.mjs', tag + 'game.txt', tag + 'over.txt', tag + 'map.txt'], { cwd: ROOT, encoding: 'utf8' });
    check('разбор присланных файлов читает все три', /идёт, волна 10/.test(said) && /пала, волна 10/.test(said) && /карта 9/.test(said), said);
    check('ошибок нет', !err.length, err);
  } catch (e) { check('сбой', false, e.message.slice(0, 700)); await b?.contexts().at(-1)?.pages()[0]?.screenshot({ path: `qa/shots/parcel-${width}-fail.png` }).catch(() => {}); } finally { await b?.close(); free(); }
  console.log(`${width}×${height}\n${out.join('\n')}`);
}
await Promise.all([run(1280, 720, false), run(390, 844, true)]);
console.log(bad ? 'НЕ ПРОШЛО' : 'всё прошло');
process.exitCode = bad ? 1 : 0;
