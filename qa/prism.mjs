// Польза призмы: одни и те же карты с призмами и без. node qa/prism.mjs --maps=24 --reps=3 --bots=разумный,медленный --prisms=3
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pool, rules, BOTS } from './bots.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  file = await rules(`gd-prism-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const n = +(a.maps ?? 24), reps = +(a.reps ?? 3), names = (a.bots ?? 'разумный,медленный').split(','), seeds = [];
for (let s = +(a.from ?? 1); seeds.length < n; s++) if (M.traits(M.makeLevel(s)).face === (a.face ?? 'crags')) seeds.push(s);
const jobs = [];
for (const name of names) for (const p of [0, +(a.prisms ?? 3)]) for (const seed of seeds) for (let rep = 0; rep < reps; rep++) jobs.push({ name, seed, rep, opt: { ...BOTS[name], prisms: p } , p });
const r = await pool(jobs), avg = v => v.reduce((x, y) => x + y, 0) / (v.length || 1);
for (const name of names) {
  const g = r.filter(q => q.name === name), by = p => seeds.map(s => avg(g.filter(q => q.seed === s && !!q.p === p).map(q => q.wave)));
  const no = by(false), yes = by(true), d = yes.map((v, i) => v - no[i]), m = avg(d), se = Math.sqrt(avg(d.map(v => (v - m) ** 2)) / (d.length - 1));
  console.log(name.padEnd(12), 'без', avg(no).toFixed(1), 'с призмами', avg(yes).toFixed(1), 'разница', m.toFixed(1), '±', (2 * se).toFixed(1), 'призм за партию', avg(g.filter(q => q.p).map(q => q.prisms)).toFixed(1));
}
