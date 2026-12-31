// Сочетания стихий: те же башни рядом, та же волна, но сочетание выключено (его числа обращены в «ничего»). node qa/combos.mjs [--maps=24] [--from=1] [--check] [--dead]
// Стенд lab.mjs: по три башни каждого вида третьего уровня без пути. Число — во сколько раз большую волну держит пара с сочетанием.
// Окупается — на 15 % и больше хотя бы против двух видов врагов, и нигде не вредит (не хуже ×0.95). --dead выключает сочетания в обоих случаях: проверка обязана упасть.
import { pool } from './bots.mjs';
import { args, geo, hold } from './lab.mjs';
/** Сочетание: пара, его числа в покое, против кого смотрим. */
export const PAIRS = {
  shatter: { crew: ['frost', 'spark'], off: { COMBO: { shatter: 1 } }, foes: ['infantry', 'pack', 'flyer', 'leech', 'mix'] },
  spread: { crew: ['flame', 'gale'], off: { COMBO: { spread: { r: 0, left: 0 } } }, foes: ['infantry', 'leech', 'shaman', 'armor', 'mix'] },
  crack: { crew: ['frost', 'ray'], off: { COMBO: { crack: { left: 0, armor: 0, ray: 1 } } }, foes: ['armor', 'iron', 'siege', 'warlord'] },
};
export const job = (M, j) => {
  const p = PAIRS[j.pair];
  return { ...j, m: hold(M, { seed: j.seed, foe: j.foe, even: true, close: true, crew: [...p.crew, ...(j.extra ? [j.extra] : [])].map(k => [k, 3, null]), set: j.on ? null : p.off }) };
};
if (process.argv[1]?.includes('combos.mjs')) {
  const a = args(), n = +(a.maps ?? 24), from = +(a.from ?? 1), seeds = Array.from({ length: n }, (_, i) => from + i), t0 = performance.now(),
    // расколотые латы берёт любой огонь: у этой пары третьим стоит Пламя
    r = await pool(Object.entries(PAIRS).flatMap(([pair, p]) => p.foes.flatMap(foe => seeds.flatMap(seed => [0, 1].map(on => ({ mod: import.meta.url, pair, foe, seed, on: a.dead ? 0 : on, was: on, extra: pair === 'crack' ? 'flame' : null }))))));
  let bad = 0;
  for (const [pair, p] of Object.entries(PAIRS)) {
    const k = p.foes.map(foe => { const at = on => geo(r.filter(q => q.pair === pair && q.foe === foe && q.was === on).map(q => q.m)); return [foe, at(1) / at(0)]; }), ok = k.filter(q => q[1] >= 1.15).length > 1 && k.every(q => q[1] >= 0.95);
    if (!ok) bad++;
    console.log(ok ? '✓' : '✗', pair.padEnd(8), p.crew.join('+').padEnd(12), k.map(([f, v]) => `${f} ×${v.toFixed(2)}`).join('  '));
  }
  console.log(`${r.length} замеров, ${((performance.now() - t0) / 1000).toFixed(0)} с`);
  if (a.check && bad) process.exitCode = 1;
}
