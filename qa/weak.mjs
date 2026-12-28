// Где тяжело: один бот на многих картах, разброс по лицам и условиям, самые трудные карты.
// node qa/weak.mjs [--maps=80] [--reps=4] [--bot='{"hinted":true}'] [--show=12,15]
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pool, rules } from './bots.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  file = await rules(`gd-weak-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const seeds = Array.from({ length: +(a.maps ?? 80) }, (_, i) => i + 1), reps = +(a.reps ?? 4), opt = JSON.parse(a.bot ?? '{"hinted":true}'),
  res = await pool(seeds.flatMap(seed => Array.from({ length: reps }, (_, rep) => ({ name: 'бот', seed, rep, opt })))),
  by = {}, rows = [], show = (a.show ?? '').split(',').map(Number), at = (v, p) => [...v].sort((x, y) => x - y)[Math.min(v.length - 1, Math.floor(v.length * p))];
for (const s of seeds) {
  const l = M.makeLevel(s), w = res.filter(q => q.seed === s).map(q => q.wave).sort((x, y) => x - y), m = l.mission.modifiers;
  for (const k of ['все', M.traits(l).face, ...(m.length ? m : ['без условий']), `входов ${l.gates.length}`]) (by[k] ??= []).push(...w);
  rows.push([w.reduce((x, y) => x + y) / reps, s, M.mapName(l), M.traits(l).face, m.join('+'), `входов ${l.gates.length}`, w.join(' ')]);
}
for (const [k, v] of Object.entries(by)) console.log(k.padEnd(13), String(v.length).padStart(4), 'партий; 10%', at(v, 0.1), 'медиана', at(v, 0.5), '90%', at(v, 0.9), 'худшая', at(v, 0), '; не дошли до 8-й', v.filter(q => q < 8).length);
rows.sort((x, y) => x[0] - y[0]);
console.log(rows.filter((r, i) => i < 14 || show.includes(r[1])).map(r => r.slice(1).join(' | ')).join('\n'));
