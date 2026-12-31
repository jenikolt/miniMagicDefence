// Галерея: все важные кадры за один проход, два браузера сразу. Одни и те же позы до и после правки.
// node qa/gallery.mjs --name=base4 [--only=late,towers,m-] [--list] [--grey] — пишет qa/shots/<name>-<поза>.png и листы <name>-sheet-<группа>.png, с --grey ещё и серые
import { chromium } from 'playwright-core';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { bundle, ROOT } from '../tools/bundle.mjs';
import { attach, slot } from '../tools/page.mjs';
import { lateText, OPEN_LATE } from './late.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('='))),
  name = a.name ?? 'ld4', OUT = path.join(ROOT, 'qa/shots');
const PC = { w: 1280, h: 720 }, PH = { w: 390, h: 844, touch: 1 }, SIDE = { w: 844, h: 390, touch: 1 };
/** Ряд башен на пустой карте: вид по столбцам, уровень по рядам. */
const TOWERS = `const s=P.createSim(P.makeLevel(7)),m=s.level.castle;c.use(s);const t=s.state;t.points=1e6;
  const K=['spark','flame','frost','ray','gale','depth'];s.level.layers.height.fill(0);s.level.layers.build.fill(1);s.level.layers.decor.fill(0);c.use(s);
  for(let l=0;l<3;l++)K.forEach((kind,i)=>{const r=s.act({do:'build',kind,cell:{x:34+i*2-l*3,z:36-i*2-l*3}});if(!r.ok)console.warn(kind,r.why);else for(let k=0;k<l;k++)s.act({do:'upgrade',tower:r.id});});
  for(const q of t.towers)q.mana=q.maxMana;c.flush();c.stage.look(36.5,28.5,1);`;
/** Восемь видов врагов в ряд, каждый под четырьмя углами. */
const FOES = `const s=P.createSim(P.makeLevel(7));s.level.layers.height.fill(0);s.level.layers.decor.fill(0);c.use(s);P.crowd(s,64,ALL);
  s.state.enemies.length=Math.min(32,s.state.enemies.length);const K=ALL;let i=0;for(const e of s.state.enemies){const k=K[i%8],r=(i/8)|0;e.kind=k;e.layer=k==='flyer'?'air':'ground';e.x=33+(i%8)*1.25-r*1.5;e.z=36-(i%8)*1.25-r*1.5;e.dir=r*Math.PI/2+.3;i++}
  s.step=()=>[];c.use(s);c.stage.look(35.5,29,1);`;
const spell = (k, w = 0) => `P.crowd(s,90,ALL);c.use(s);const m=s.level.castle;s.state.store.max=s.state.store.mana=999;${w ? `for(const e of s.state.enemies)e.ward=e.maxHp*.4;` : ''}const e=s.state.enemies.filter(e=>Math.hypot(e.x-m.x,e.z-m.z)<9)[3];const r=s.act({do:'cast',spell:'${k}',at:{x:e.x,z:e.z}});if(!r.ok)console.warn(r.why);c.stage.look((e.x+m.x)/2,(e.z+m.z)/2,1);`;
/** Заклинание посреди настоящей поздней волны: по самому густому месту у замка. */
const war = k => `const m=s.level.castle,E=s.state.enemies.filter(e=>Math.hypot(e.x-m.x,e.z-m.z)<11&&e.layer!=='under');s.state.store.max=s.state.store.mana=999;for(const q in s.state.cool)s.state.cool[q]=0;
  let at=null,n=-1;for(const e of E){const q=E.filter(o=>Math.hypot(o.x-e.x,o.z-e.z)<2.2).length;if(q>n)n=q,at={x:e.x,z:e.z};}const r=s.act({do:'cast',spell:'${k}',at});if(!r.ok)console.warn('${k}',r.why);`;
/** t — секунд до кадра; late — снимок настоящей партии; js — подготовка (P, c, s, ALL). */
const POSES = {
  'calm': { ...PC, seed: 5, js: `c.run.paused=true`, t: 0.5 },
  'land-swamp': { ...PC, seed: 3, js: `c.run.paused=true;c.stage.look(16,28,1)`, t: 0.5 },
  'land-river': { ...PC, seed: 5, js: `c.run.paused=true;c.stage.look(32,32,1)`, t: 0.5 },
  'land-crag': { ...PC, seed: 9, js: `c.run.paused=true;c.stage.look(24,34,1)`, t: 0.5 },
  'weather-fog': { ...PC, seed: 7, set: 1, js: `const q=P.makeLevel(7);q.mission.modifiers=['fog'];s=P.createSim(q);c.use(s);s.state.points=5000;q.hills.flatMap(h=>h.slots.slice(0,1)).slice(0,6).forEach((cell,i)=>s.act({do:'build',kind:['spark','flame','frost','ray','gale','depth'][i],cell}));P.crowd(s,80,ALL);c.use(s)`, t: 1.5 },
  'weather-storm': { ...PC, seed: 33, js: `P.crowd(s,80,ALL);c.use(s)`, t: 1.5 },
  'weather-dry': { ...PC, seed: 5, js: `P.crowd(s,80,ALL);c.use(s)`, t: 1.5 },
  'weather-clear': { ...PC, seed: 1, js: `P.crowd(s,80,ALL);c.use(s)`, t: 1.5 },
  'towers': { ...PC, px: 3, js: TOWERS, t: 0.5 },
  'foes': { ...PC, px: 3, js: FOES, t: 0.4 },
  'spell-meteor': { ...PC, set: 1, js: spell('meteor'), t: 1.1 },
  'spell-quake': { ...PC, set: 1, js: spell('quake'), t: 0.4 },
  'spell-dome': { ...PC, set: 1, js: spell('dome'), t: 1 },
  'spell-tide': { ...PC, set: 1, js: spell('tide'), t: 0.8 },
  'war-meteor': { ...PH, late: '7:22', t: 5, then: war('meteor'), t2: 1.1 }, 'war-quake': { ...PH, late: '7:22', t: 5, then: war('quake'), t2: 0.4 },
  'war-dome': { ...PH, late: '7:22', t: 5, then: war('dome'), t2: 1 }, 'war-tide': { ...PH, late: '7:22', t: 5, then: war('tide'), t2: 0.8 },
  'late7': { ...PC, late: '7:22', t: 6 }, 'late9': { ...PC, late: '9:24', t: 6 }, 'late33': { ...PC, late: '33:20', t: 6 },
  'late14': { ...PC, late: '14:16', t: 6 }, 'late5': { ...PC, late: '5:20', t: 6 }, 'late2': { ...PC, late: '2:22', t: 6 },
  'm-late7': { ...PH, late: '7:22', t: 6 }, 'm-late9': { ...PH, late: '9:24', t: 6 }, 'm-late5': { ...PH, late: '5:20', t: 6 }, 'm-late2': { ...PH, late: '2:22', t: 6 },
  'm-late3': { ...PH, late: '3:18', t: 6 }, 'm-late33': { ...PH, late: '33:20', t: 6 },
  'l-late7': { ...SIDE, late: '7:22', t: 6 }, 'l-late9': { ...SIDE, late: '9:24', t: 6 },
};
const want = Object.entries(POSES).filter(([k]) => !a.only || a.only.split(',').some(o => k.startsWith(o)));
if ('list' in a) { console.log(want.map(q => q[0]).join('\n')); process.exit(); }
mkdirSync(OUT, { recursive: true });
const { js, css } = await bundle(), info = {};
async function lane(list) {
  if (!list.length) return;
  const free = await slot();
  let b;
  try {
    b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
    const pages = {};
    for (const [k, q] of list) {
      const id = `${q.w}x${q.h}`;
      if (!pages[id]) {
        const p = (pages[id] = await b.newPage({ viewport: { width: q.w, height: q.h }, deviceScaleFactor: q.touch ? 3 : 1, hasTouch: !!q.touch, isMobile: !!q.touch }));
        p.on('pageerror', e => console.log('ОШИБКА', k, e.message.slice(0, 300)));
        p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), k, m.text().slice(0, 300)));
        await attach(p, { js, css });
        await p.goto(`http://qa.local/?qa&quality=${q.touch ? 1 : 2}`);
        await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
        await p.evaluate(() => { document.body.classList.add('bare'); window.__px = __mmd.ctx.stage.pixel; });
      }
      const p = pages[id];
      await p.evaluate(`(()=>{const P=__mmd,c=P.ctx;c.stage.zoom(${q.px ?? 'window.__px'});c.run.paused=false;${q.late ? `${OPEN_LATE}(${lateText(...q.late.split(':'))})` : `c.use(P.createSim(P.makeLevel(${q.seed ?? 7})))`};
        let s=c.sim;const m=s.level.castle,ALL=['infantry','pack','armor','flyer','digger','siege','leech','shaman'];c.stage.look(m.x+.5,m.z+.5,1);
        ${q.set ? `s.state.points+=5000;s.level.hills.flatMap(h=>h.slots.slice(0,1)).sort((p,q)=>Math.hypot(p.x-m.x,p.z-m.z)-Math.hypot(q.x-m.x,q.z-m.z)).slice(0,6).forEach((cell,i)=>s.act({do:'build',kind:['spark','flame','frost','ray','gale','depth'][i],cell}));c.flush();` : ''}
        {${q.js ?? ''}}})()`);
      if (q.then) await p.evaluate(`(()=>{for(let i=0;i<${Math.round(q.t * 30)};i++)__mmd.tick(1/30);const P=__mmd,c=P.ctx,s=c.sim;{${q.then}}})()`);
      info[k] = await p.evaluate(async n => {
        for (let i = 0; i < n; i += 15) { for (let j = 0; j < Math.min(15, n - i); j++) __mmd.tick(1 / 30); await new Promise(r => setTimeout(r)); }
        const shade = __mmd.step(1 / 30, 1, true);
        for (let i = 0; i < 3; i++) __mmd.step(1 / 300, 1, false); // счётчик теней доживает
        return { тени: shade.calls, ...__mmd.step(1 / 300, 1, false) };
      }, Math.round((q.t2 ?? q.t) * 30));
      await p.screenshot({ path: path.join(OUT, `${name}-${k}.png`) });
    }
  } finally {
    await b?.close();
    free();
  }
}
const half = want.map((q, i) => [q, i]);
await Promise.all([0, 1].map(n => lane(half.filter(([, i]) => i % 2 === n).map(([q]) => q))));
for (const [k] of want) console.log(k.padEnd(14), JSON.stringify(info[k]));
// листы: по группе до слова через дефис или до цифры
const groups = {};
for (const [k, q] of want) (groups[(q.touch ? k.split('-')[0] : k.replace(/[-\d].*/, ''))] ??= []).push([k, q]);
for (const [g, list] of Object.entries(groups)) {
  if (list.length < 2) continue;
  const W = list[0][1].h > list[0][1].w ? 500 : 960, H = Math.round((W * list[0][1].h) / list[0][1].w), C = W < 600 ? 3 : 2;
  const im = await Promise.all(list.map(([k]) => sharp(path.join(OUT, `${name}-${k}.png`)).resize(W, H).toBuffer()));
  await sharp({ create: { width: W * C, height: H * Math.ceil(im.length / C), channels: 3, background: '#333' } }).composite(im.map((input, i) => ({ input, left: (i % C) * W, top: ((i / C) | 0) * H }))).png().toFile(path.join(OUT, `${name}-sheet-${g}.png`));
  if ('grey' in a) await sharp(path.join(OUT, `${name}-sheet-${g}.png`)).greyscale().toFile(path.join(OUT, `${name}-grey-${g}.png`));
  console.log(`qa/shots/${name}-sheet-${g}.png: ${list.map(q => q[0]).join(', ')}`);
}
