// Стенд: оборона из заданных башен третьего уровня против волны из одного вида. Какую волну она держит — ищем делением пополам.
// Им меряют пути (paths.mjs) и сочетания (combos.mjs). crew — [вид, сколько, путь], base — чем занята остальная оборона.
import { makeBot } from './brain.mjs';
const LADDER = Array.from({ length: 34 }, (_, i) => 0.1 * 1.15 ** i);
export const LORDS = ['warlord', 'brood', 'wyrm', 'mole'];
/** Башня, которая этому врагу почти не мешает: ею занята остальная оборона. */
export const WEAK = { infantry: 'depth', pack: 'flame', armor: 'gale', flyer: 'flame', digger: 'spark', siege: 'depth', leech: 'depth', shaman: 'gale', warlord: 'flame', brood: 'depth', wyrm: 'flame', mole: 'gale' };
/** Обычная смешанная волна. */
const HOST = [['infantry', 0.25], ['pack', 0.2], ['armor', 0.2], ['flyer', 0.2], ['digger', 0.15]];

/** Волна на all бюджета: из одного вида; mix — смешанная; iron — латники с пехотой; вожак — со свитой из пехоты; lord:вожак — смешанная волна с вожаком, как в игре. */
export function squads(M, foe, all, G) {
  const mixed = all => HOST.map(([k, w], i) => M.squad(k, all * w, i % G)), three = f => [0, 1, 2].flatMap(i => f(i % G));
  if (foe.startsWith('lord:')) return [M.squad(foe.slice(5), all * M.BOSS.share, 0), ...mixed(all * (1 - M.BOSS.share))];
  if (foe === 'mix') return mixed(all);
  // латники со свитой: такой бывает волна Железного похода
  if (foe === 'iron') return [['armor', 0.6], ['infantry', 0.4]].map(([k, w], i) => M.squad(k, all * w, i % G));
  if (LORDS.includes(foe)) return [M.squad(foe, all * 0.65, 0), M.squad('infantry', all * 0.35, 0)];
  // шаман один не ходит: щит нужен чужой
  if (foe === 'shaman') return three(g => [M.squad('shaman', all / 9, g), M.squad('infantry', (all * 2) / 9, g)]);
  return three(g => [M.squad(foe, all / 3, g)]);
}
/** Наибольшая волна (1 — обычная wave-я), которую держит оборона. set — числа правил только на этот стенд: { COMBO: { shatter: 1 } }. */
export function hold(M, { seed, foe, crew, wave = 18, even = false, set = null, magic = null, close = false }) {
  const was = set && patch(M, set);
  try {
    const level = M.makeLevel(seed), G = level.gates.length, unit = M.budget(wave), sim = M.createSim(level), s = sim.state;
    // стихия земли сдвинула бы сравнение: на стенде земля ровная
    if (even) level.mission.lesson = true;
    const lab = M.createSim(level, sim.snapshot()), S = lab.state;
    S.source.level = 6;
    S.source.rate = M.sourceRate(6);
    S.store.max = M.storeMax(6);
    while (S.crystals.length < 6) S.crystals.push({ id: S.crystals.length, tower: null, via: [], turning: 0, flow: 0 });
    S.wave = wave - 1;
    // по одной каждого вида по очереди: места достаются поровну
    const left = crew.map(([kind, n, path]) => ({ kind, n, path }));
    for (let turn = 0; left.some(q => q.n > 0); turn++) {
      const q = left[turn % left.length];
      if (q.n-- <= 0) continue;
      S.points = 1e5;
      const cell = (close && turn % left.length && beside(level, lab, S.towers.at(-(turn % left.length))?.cell, q.kind)) || makeBot(M, lab, { prisms: 0 }, seed).place(q.kind);
      if (!cell) continue;
      const id = lab.act({ do: 'build', kind: q.kind, cell }).id;
      lab.act({ do: 'upgrade', tower: id });
      lab.act({ do: 'upgrade', tower: id, path: q.path ?? 'a' });
      // «без пути» — башня из старой партии: точка отсчёта
      if (!q.path) S.towers.at(-1).path = null;
    }
    S.points = 0;
    for (const t of S.towers) t.mana = t.maxMana;
    const snap = lab.snapshot(), holds = m => {
      const st = structuredClone(snap), all = unit * m;
      st.next.groups = squads(M, foe, all, G);
      st.next.n = wave;
      st.store.mana = st.store.max;
      const q = M.createSim(level, st), bot = makeBot(M, q, { frozen: true, prisms: 0, magic: magic ? 0.8 : 0, spells: magic && [magic] }, seed);
      bot.ready();
      q.act({ do: 'wave' });
      while (q.state.phase === 'wave' && q.state.time < 400) { bot(); q.step(); }
      return q.state.phase !== 'over' && q.state.stats.lost - S.stats.lost <= S.towers.length / 2;
    };
    let lo = -1, hi = LADDER.length;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (holds(LADDER[m])) lo = m; else hi = m; }
    return LADDER[Math.max(0, lo)];
  } finally {
    if (was) patch(M, was);
  }
}
/** Ближайшая к первой башне клетка, где можно строить, не дальше трёх клеток: холм лучше поля. */
function beside(l, sim, c, kind) {
  let best = null, low = 3.2;
  if (c) for (let z = c.z - 3; z <= c.z + 3; z++) for (let x = c.x - 3; x <= c.x + 3; x++) {
    const d = Math.hypot(x - c.x, z - c.z) - (l.layers.height[z * l.size + x] ? 1 : 0);
    if (d < low && sim.can({ do: 'build', kind, cell: { x, z } }).ok && sim.route({ x, z })) [low, best] = [d, { x, z }];
  }
  return best;
}
/** Подменить числа правил и вернуть прежние. */
function patch(M, set) {
  const old = {};
  for (const [k, v] of Object.entries(set)) old[k] = v && typeof v === 'object' ? patch(M[k], v) : M[k], v && typeof v === 'object' ? 0 : (M[k] = v);
  return old;
}
export const geo = v => Math.exp(v.reduce((x, y) => x + Math.log(y), 0) / (v.length || 1));
/** Среднее и две его ошибки. */
export const mean = v => { const m = v.reduce((x, y) => x + y, 0) / (v.length || 1); return [m, v.length > 1 ? 2 * Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length / (v.length - 1)) : 0]; };
export const args = () => Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, ...v]) => [k, v.join('=') || '1']));
