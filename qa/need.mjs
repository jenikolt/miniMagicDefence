// Нужен ли вид башни: умелый с ней и без неё на одних и тех же картах, разница с погрешностью (две ошибки среднего).
// node qa/need.mjs [--kind=ray] [--maps=200] [--reps=2] [--from=1] [--under=iron]
import { BOTS, pool } from './bots.mjs';
const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])),
  WITHOUT = { spark: 'без_искры', flame: 'без_пламени', frost: 'без_стужи', ray: 'без_луча', gale: 'без_вихря', depth: 'без_глубины' },
  kind = a.kind ?? 'ray', maps = +(a.maps ?? 200), reps = +(a.reps ?? 2), from = +(a.from ?? 1), under = a.under ?? (kind === 'ray' ? 'iron' : ''),
  names = ['разумный', WITHOUT[kind]], avg = v => v.reduce((x, y) => x + y, 0) / v.length;
const res = await pool(names.flatMap(name => Array.from({ length: maps * reps }, (_, i) => ({ name, seed: from + Math.floor(i / reps), rep: i % reps, opt: BOTS[name] })))),
  rows = Array.from({ length: maps }, (_, i) => {
    const of = n => res.filter(q => q.name === n && q.seed === from + i);
    return { gap: avg(of(names[1]).map(q => q.wave)) - avg(of(names[0]).map(q => q.wave)), planned: of(names[0])[0].planned };
  }),
  say = (what, v) => { const m = avg(v); console.log(`${what}: карт ${v.length}, ${names[1]} против умелого ${m.toFixed(2)} ± ${(2 * Math.sqrt(avg(v.map(x => (x - m) ** 2)) / (v.length - 1))).toFixed(2)} волны`); };
say('все', rows.map(r => r.gap));
if (under) say(`условие ${under}`, rows.filter(r => r.planned.includes(under)).map(r => r.gap));
const mine = res.filter(q => q.name === names[0]).map(q => q.kinds[kind] ?? 0);
console.log(`умелый строит ${kind}: ${Math.round(100 * avg(mine.map(n => +(n > 0))))}% партий, ${avg(mine).toFixed(1)} за партию`);
