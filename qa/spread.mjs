// Жребий: насколько расходятся партии одного и того же игрока на одной и той же карте. node qa/spread.mjs [--maps=30] [--reps=6] [--from=1] [--bots=разумный,по_подсказкам,новичок]
// σ — разброс волны внутри карты (среднее по картам); рано — доля партий, упавших раньше половины медианы своей карты.
import { pool, BOTS } from './bots.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  maps = +(a.maps ?? 30), reps = +(a.reps ?? 6), from = +(a.from ?? 1), names = (a.bots ?? 'разумный,по_подсказкам,новичок').split(',');
const jobs = names.flatMap(name => Array.from({ length: maps * reps }, (_, i) => ({ name, seed: from + Math.floor(i / reps), rep: i % reps, opt: BOTS[name] }))),
  r = await pool(jobs), avg = v => v.reduce((x, y) => x + y, 0) / (v.length || 1), at = (v, p) => [...v].sort((x, y) => x - y)[Math.floor(v.length * p)];
for (const name of names) {
  const by = Array.from({ length: maps }, (_, m) => r.filter(q => q.name === name && q.seed === m + from).map(q => q.wave)), all = by.flat(),
    sd = by.map(w => Math.sqrt(avg(w.map(x => (x - avg(w)) ** 2)) * (reps / (reps - 1)))),
    early = by.flatMap(w => w.map(x => +(x < at(w, 0.5) / 2)));
  console.log(name.padEnd(14), `медиана ${at(all, 0.5)} (10% ${at(all, 0.1)}, 90% ${at(all, 0.9)})`, `σ внутри карты ${avg(sd).toFixed(2)} ± ${(2 * Math.sqrt(avg(sd.map(v => (v - avg(sd)) ** 2)) / (maps - 1))).toFixed(2)}`, `размах ${avg(by.map(w => Math.max(...w) - Math.min(...w))).toFixed(1)}`, `рано ${(100 * avg(early)).toFixed(1)}%`);
}
