// Карты числами: сколько попыток, что бракует, время, черты. node qa/maps.mjs [--n=1000] [--list=20] [--ascii=N [--lesson]]
import { rules } from './bots.mjs';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const file = await rules(`gd-maps-${process.pid}`),
  M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  n = +(a.n ?? 1000);
if (a.ascii) {
  const l = M.makeLevel(+a.ascii, !!a.lesson), S = l.size, g = l.layers;
  console.log(M.mapName(l), M.traits(l), l.mission.modifiers, M.mapNotes(l));
  const mark = (x, z) => {
    const i = z * S + x;
    if (l.gates.some(q => q.cell.x === x && q.cell.z === z)) return 'G';
    if (g.build[i] === 2) return '#';
    return g.height[i] || ['', 'K', '~', '%', '='][g.ground[i]] || (g.moveCost[i] === 2 ? '.' : ' ');
  };
  for (let z = 0; z < S; z++) console.log(Array.from({ length: S }, (_, x) => mark(x, z)).join(' '));
  process.exit();
}
const faces = {}, why = {}, times = [];
let spare = 0;
for (let seed = 1; seed <= n; seed++) {
  const t = performance.now(), l = M.makeLevel(seed);
  times.push(performance.now() - t);
  spare += +l.fallback;
  let k = 0, r;
  for (; k < 20; k++) {
    r = M.trial(seed, k);
    if (!r.bad.length) break;
    if (seed <= 300) for (const b of r.bad) (why[r.face] ??= {})[b] = (why[r.face][b] ?? 0) + 1;
  }
  const f = (faces[r.face] ??= { карт: 0, попыток: 0, запасных: 0, мест: 0, 'в тени': 0, 'земли в тени %': 0, входов: 0 }),
    sh = M.createSim(l).shadow(), sl = l.hills.flatMap(h => h.slots);
  f.карт++;
  f.попыток += k + 1;
  f.запасных += +l.fallback;
  f.мест += sl.length;
  f['в тени'] += sl.filter(q => sh[q.z * l.size + q.x]).length;
  const open = l.layers.build.reduce((n, b) => n + +(b > 0), 0);
  f['земли в тени %'] += (100 * sh.reduce((n, v, i) => n + +(v && l.layers.build[i] > 0), 0)) / open;
  f.входов += l.gates.length;
  if (seed <= +(a.list ?? 0)) console.log(seed, M.mapName(l), '|', r.face, l.mission.modifiers.join('+'), 'мест', sl.length);
}
times.sort((x, y) => x - y);
for (const f of Object.values(faces)) for (const k of ['попыток', 'мест', 'в тени', 'земли в тени %', 'входов']) f[k] = +(f[k] / f.карт).toFixed(1);
console.table(faces);
console.log('брак первых 300:', why);
console.log(`запасных ${spare} из ${n}; мс: среднее ${(times.reduce((x, y) => x + y) / n).toFixed(1)}, 95% ${times[Math.floor(n * 0.95)].toFixed(0)}, худшее ${times.at(-1).toFixed(0)}`);
