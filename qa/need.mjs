// Нужен ли вид башни: умелый с ней и без неё на одних и тех же картах, разница с погрешностью (две ошибки среднего).
// node qa/need.mjs [--kind=ray|all] [--maps=200] [--reps=2] [--from=1] [--under=iron] [--check]
// --check: без вида умелый теряет хотя бы полволны, и потеря больше погрешности.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BOTS, pool, rules } from './bots.mjs';
import { args, mean } from './lab.mjs';
const a = args(), file = await rules(`gd-need-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const WITHOUT = { spark: 'без_искры', flame: 'без_пламени', frost: 'без_стужи', ray: 'без_луча', gale: 'без_вихря', depth: 'без_глубины' },
  kinds = !a.kind || a.kind === 'all' ? Object.keys(WITHOUT) : a.kind.split(','), maps = +(a.maps ?? 200), reps = +(a.reps ?? 2), from = +(a.from ?? 1), names = ['разумный', ...kinds.map(k => WITHOUT[k])],
  seeds = Array.from({ length: maps }, (_, i) => from + i), about = Object.fromEntries(seeds.map(s => { const l = M.makeLevel(s); return [s, [M.traits(l).face, ...l.mission.modifiers]]; })), sum = {},
  res = await pool(names.flatMap(name => seeds.flatMap(seed => Array.from({ length: reps }, (_, rep) => ({ name, seed, rep, opt: BOTS[name] })))));
for (const q of res) sum[q.name + q.seed] = (sum[q.name + q.seed] ?? 0) + q.wave / reps;
const say = ([m, e]) => `${m > 0 ? '+' : ''}${m.toFixed(2)} ± ${e.toFixed(2)}`, cols = ['все', 'river', 'lakes', 'swamp', 'crags', 'open', ...(a.under ? [a.under] : [])];
console.log(`умелый в среднем ${mean(seeds.map(s => sum['разумный' + s])).map(v => v.toFixed(1)).join(' ± ')}; на сколько волн меняется без вида`);
console.log(' '.repeat(12), cols.map(c => c.padStart(15)).join(''), '  умелый строит');
let bad = 0;
for (const k of kinds) {
  const at = c => mean(seeds.filter(s => c === 'все' || about[s].includes(c)).map(s => sum[WITHOUT[k] + s] - sum['разумный' + s])), [m, e] = at('все'), mine = res.filter(q => q.name === 'разумный').map(q => q.kinds[k] ?? 0), ok = -m >= 0.5 && -m > e;
  if (!ok) bad++;
  console.log((ok ? '✓ ' : '✗ ') + WITHOUT[k].padEnd(11), cols.map(c => say(at(c)).padStart(15)).join(''), `  ${Math.round(100 * mean(mine.map(n => +(n > 0)))[0])}% партий, ${mean(mine)[0].toFixed(1)} за партию`);
}
if (a.check && bad) process.exitCode = 1;
