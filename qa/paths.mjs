// Два пути каждой башни против своей пары. node qa/paths.mjs [--kind=ray] [--maps=8] [--labs=10] [--from=1] [--check]
// Земли: целые партии с упором на башню, путь у неё задан; по maps карт каждого лица, одна и та же карта обоим путям. Число — на сколько волн b дальше a, ± две ошибки.
// Враги: стенд lab.mjs, четыре башни вида на пути a или b и три посторонние против волны из одного вида. Число — во сколько раз большую волну держит b, чем a.
// Путь нужен, если он хоть где-то лучше пары заметно: на земле — больше чем на волну и больше погрешности, против врага — в 1.15 раза.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pool, rules } from './bots.mjs';
import { args, geo, hold, LORDS, mean, WEAK } from './lab.mjs';
/** Стужа и Вихрь сами почти не бьют: им дают в пару тех, кто бьёт, — Пламя и Искру. */
const HELPERS = ['frost', 'gale'];
export const job = (M, j) => ({ ...j, m: hold(M, { seed: j.seed, foe: j.foe, even: true, crew: [[j.kind, 4, j.path], ...(HELPERS.includes(j.kind) ? [['flame', 2, null], ['spark', 2, null]] : [[j.base, 3, null]])] }) });
if (process.argv[1]?.includes('paths.mjs')) {
  const a = args(), file = await rules(`gd-paths-${process.pid}`), M = await import(pathToFileURL(file).href), { focus } = await import('./mix.mjs');
  rmSync(file, { force: true });
  const kinds = a.kind ? a.kind.split(',') : [...M.TOWER_KINDS], n = +(a.maps ?? 8), labs = +(a.labs ?? 10), from = +(a.from ?? 1), t0 = performance.now(),
    faces = ['river', 'lakes', 'swamp', 'crags', 'open'], maps = Object.fromEntries(faces.map(f => [f, []])), foes = [...M.ENEMY_KINDS, ...LORDS];
  for (let s = from; n && faces.some(f => maps[f].length < n); s++) { const f = M.traits(M.makeLevel(s)).face; if (maps[f].length < n) maps[f].push(s); }
  const jobs = kinds.flatMap(kind => ['a', 'b', null].flatMap(path => [
      ...(path ? faces : []).flatMap(face => maps[face].map(seed => ({ name: `${kind}:${path}:${face}`, seed, opt: { mix: focus(kind), prisms: 2, paths: { [kind]: path } } }))),
      ...foes.filter(foe => kind !== 'depth' || !['flyer', 'wyrm'].includes(foe)).filter(foe => kind !== 'flame' || !['flyer', 'wyrm'].includes(foe))
        .flatMap(foe => Array.from({ length: labs }, (_, i) => ({ mod: import.meta.url, kind, path, foe, base: WEAK[foe] === kind ? 'depth' : WEAK[foe], seed: from + i }))),
    ])), r = await pool(jobs), bad = [];
  console.log(`на сколько волн путь b дальше a, по ${n} карт`.padEnd(48), faces.map(f => f.padStart(12)).join(''), '   средняя a / b');
  const better = Object.fromEntries(kinds.map(k => [k, { a: [], b: [] }]));
  if (n) for (const kind of kinds) {
    const wave = (p, f, s) => r.find(q => q.name === `${kind}:${p}:${f}` && q.seed === s).wave,
      cells = faces.map(f => { const [d, e] = mean(maps[f].map(s => wave('b', f, s) - wave('a', f, s))); if (Math.abs(d) > Math.max(1, e)) better[kind][d > 0 ? 'b' : 'a'].push(f); return `${d > 0 ? '+' : ''}${d.toFixed(1)}±${e.toFixed(1)}`.padStart(12); }),
      all = p => mean(faces.flatMap(f => maps[f].map(s => wave(p, f, s))))[0].toFixed(1);
    console.log(kind.padEnd(48), cells.join(''), `   ${all('a')} / ${all('b')}`);
  }
  if (labs) {
    console.log(`\nво сколько раз большую волну держит b, чем a${' '.repeat(5)}`, foes.map(f => f.padStart(9)).join(''));
    const at = (kind, p, foe) => geo(r.filter(q => q.kind === kind && q.path === p && q.foe === foe).map(q => q.m)), has = (kind, foe) => r.some(q => q.kind === kind && q.foe === foe);
    for (const kind of kinds) for (const p of ['a', 'b']) console.log(`${kind} ${p} против башни без пути`.padEnd(48), foes.map(foe => (has(kind, foe) ? `×${(at(kind, p, foe) / at(kind, null, foe)).toFixed(2)}` : '—').padStart(9)).join(''));
    for (const kind of kinds) console.log(`${kind} b против a`.padEnd(48), foes.map(foe => {
      const k = has(kind, foe) ? at(kind, 'b', foe) / at(kind, 'a', foe) : 0;
      if (k > 1.15) better[kind].b.push(foe); else if (k && k < 1 / 1.15) better[kind].a.push(foe);
      return (k ? `×${k.toFixed(2)}` : '—').padStart(9);
    }).join(''));
  }
  for (const kind of kinds) for (const p of ['a', 'b']) { const w = better[kind][p]; console.log(w.length ? '✓' : '✗', kind, p, 'лучше пары:', w.join(', ') || 'нигде'); if (!w.length) bad.push(kind + p); }
  console.log(`${r.length} замеров, ${((performance.now() - t0) / 1000).toFixed(0)} с`);
  if (a.check && bad.length) process.exitCode = 1;
}
