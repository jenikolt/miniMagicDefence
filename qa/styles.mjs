// Доказательство «разные карты требуют разной обороны»: одни и те же стили на многих картах.
// node qa/styles.mjs [--maps=48] [--reps=4] [--from=1] [--face=crags] [--only=a,b] [--each] [--check]
// Мера без подгонки: лучший стиль карты выбирается по половине партий, а выигрыш считается на другой половине.
// Если карты на деле одинаковы, выигрыш в среднем не больше нуля, а доли «лучше» и «хуже» на 3 волны равны.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pool, rules } from './bots.mjs';
// Доли видов постоянны: бот, который сам подбирает башни под идущих врагов, везде играл бы одинаково хорошо и карт не различил бы.
const нужное = { ray: 1.5, gale: 1.5, depth: 1 }, ровно = { spark: 3, flame: 3, frost: 2, ...нужное }, искра = { spark: 5, flame: 1, frost: 2, ...нужное }, огонь = { spark: 1, flame: 4, frost: 3, ...нужное },
  небо = { spark: 2, flame: 2, frost: 1.5, ray: 1.5, gale: 4, depth: 0.5 }, недра = { spark: 2.5, flame: 2.5, frost: 1.5, ray: 1.5, gale: 0.5, depth: 3 };
export const STYLES = {
  ровно: { mix: ровно, prisms: 0 },
  искра: { mix: искра, prisms: 0 },
  огонь: { mix: огонь, prisms: 0 },
  небо: { mix: небо, prisms: 0 },
  недра: { mix: недра, prisms: 0 },
  'огонь поле': { mix: огонь, place: 'field', prisms: 0 },
  'огонь далеко': { mix: огонь, zone: 'far', prisms: 0 },
  'ровно призмы': { mix: ровно, prisms: 2 },
  'искра призмы': { mix: искра, prisms: 2 },
  'огонь призмы': { mix: огонь, prisms: 2 },
  'небо призмы': { mix: небо, prisms: 2 },
  'недра призмы': { mix: недра, prisms: 2 },
};
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  file = await rules(`gd-styles-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const reps = +(a.reps ?? 4), names = a.only ? a.only.split(a.only.includes('{') ? ';' : ',') : Object.keys(STYLES), seeds = [], face = {}, mods = {}, t0 = performance.now();
for (let s = +(a.from ?? 1); seeds.length < +(a.maps ?? 48); s++) {
  const l = M.makeLevel(s), f = M.traits(l).face;
  if (a.face && f !== a.face) continue;
  seeds.push(s);
  face[s] = f;
  mods[s] = l.mission.modifiers;
}
const jobs = seeds.flatMap(seed => names.flatMap(name => Array.from({ length: reps }, (_, rep) => ({ name, seed, rep, opt: STYLES[name] ?? JSON.parse(name) })))),
  res = await pool(jobs), cube = {};
for (const r of res) ((cube[r.seed] ??= {})[r.name] ??= [])[r.rep] = r.wave;
const avg = v => v.reduce((x, y) => x + y, 0) / (v.length || 1), half = (v, h) => avg(v.filter((_, i) => i % 2 === h)),
  top = f => names.reduce((x, y) => (f(y) > f(x) ? y : x)),
  mean = n => avg(seeds.map(s => avg(cube[s][n])));
// средние по лицам и условиям
const group = (title, keys, has) => {
  console.log(`\n${title.padEnd(17)}${keys.map(k => k.padStart(8)).join('')}`);
  for (const n of names) console.log(n.padEnd(17) + keys.map(k => avg(seeds.filter(s => has(s, k)).map(s => avg(cube[s][n]))).toFixed(1).padStart(8)).join(''));
};
group('стиль \\ лицо', ['все', ...new Set(Object.values(face))], (s, k) => k === 'все' || face[s] === k);
group('стиль \\ условие', ['нет', 'drought', 'storm', 'fog', 'swarm', 'iron'], (s, k) => (k === 'нет' ? !mods[s].length : mods[s].includes(k)));
const wins = {}, gain = [];
for (const h of [0, 1]) {
  const all = top(n => avg(seeds.map(s => half(cube[s][n], h)))); // лучший в среднем
  for (const s of seeds) {
    const own = top(n => half(cube[s][n], h));
    wins[own] = (wins[own] ?? 0) + 0.5;
    gain.push({ s, own, all, d: half(cube[s][own], 1 - h) - half(cube[s][all], 1 - h) });
  }
}
if (a.each) for (const s of seeds) console.log(s, face[s], mods[s].join('+'), names.map(n => avg(cube[s][n]).toFixed(0)).join(' '), '|', top(n => avg(cube[s][n])));
const part = f => (100 * gain.filter(f).length) / gain.length, m = avg(gain.map(g => g.d));
console.log(`\nлучший в среднем: ${top(mean)} (${mean(top(mean)).toFixed(1)}); местные лучшие:`, Object.entries(wins).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', '));
console.log(`местный лучший против лучшего в среднем, на других партиях: в среднем ${m >= 0 ? '+' : ''}${m.toFixed(2)} волны; лучше на 3 и больше — ${part(g => g.d >= 3).toFixed(0)} %, хуже — ${part(g => g.d <= -3).toFixed(0)} %`);
console.log(`${seeds.length} карт, ${res.length} партий, ${((performance.now() - t0) / 1000).toFixed(0)} с`);
if (a.check && !(m > 0.8 && Object.keys(wins).length > 4)) process.exitCode = 1;
