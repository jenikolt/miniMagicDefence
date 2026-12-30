// Ответы на врагов: волна из одного вида против обороны без ответа и с каждой башней и заклинанием.
// node qa/answers.mjs [--maps=12] [--from=501] [--only=digger,siege] [--check] [--matrix]
// Мера — во сколько раз большую волну выдерживает замок, потеряв не больше половины башен. Денег у всех поровну: «с ответом» половина их уходит на башню-ответ.
// Ответ заметен, если волна растёт хотя бы в 1.3 раза. --matrix — оборона из одного вида башен против каждого врага.
import { pool } from './bots.mjs';
import { makeBot } from './brain.mjs';
const LADDER = Array.from({ length: 22 }, (_, i) => 0.12 * 1.25 ** i);
/** Башня, которая этому врагу почти не мешает: ею занята остальная оборона. */
const WEAK = { infantry: 'depth', pack: 'flame', armor: 'gale', flyer: 'flame', digger: 'spark', siege: 'depth', leech: 'depth', shaman: 'gale' };
const TOWERS = ['spark', 'flame', 'frost', 'ray', 'gale', 'depth'], SPELLS = ['meteor', 'quake', 'dome', 'tide'], FOES = Object.keys(WEAK), WAVE = 13, PURSE = 1700;

export function job(M, { seed, foe, base, add, magic }) {
  const level = M.makeLevel(seed), G = level.gates.length, unit = M.budget(WAVE);
  const sim = M.createSim(level), s = sim.state, buy = (kinds, points) => { s.points = points; makeBot(M, sim, { kinds, economy: false, prisms: 0 }, seed).shop(); };
  s.source.level = 4;
  s.source.rate = M.sourceRate(4);
  s.store.max = M.storeMax(4);
  while (s.crystals.length < 5) s.crystals.push({ id: s.crystals.length, tower: null, via: [], turning: 0, flow: 0 });
  s.wave = WAVE - 1;
  // сначала башни ответа, чтобы им достались хорошие места, потом остальные: на тех же правах
  buy({ [add ?? base]: 1 }, PURSE / 2);
  buy({ [base]: 1 }, PURSE / 2);
  for (const t of s.towers) t.mana = t.maxMana;
  const snap = sim.snapshot(), holds = m => {
    const st = structuredClone(snap);
    st.next = { n: WAVE, groups: [0, 1, 2].map(i => M.squad(foe, (unit * m) / 3, i % G)) };
    // шаман один не ходит: щит нужен чужой
    if (foe === 'shaman') st.next.groups = [0, 1, 2].flatMap(i => [M.squad('shaman', (unit * m) / 9, i % G), M.squad('infantry', (unit * m * 2) / 9, i % G)]);
    st.store.mana = st.store.max;
    const q = M.createSim(level, st), bot = makeBot(M, q, { frozen: true, prisms: 0, magic: magic ? 0.8 : 0, spells: magic && [magic] }, seed);
    bot.ready();
    q.act({ do: 'wave' });
    while (q.state.phase === 'wave' && q.state.time < 400) { bot(); q.step(); }
    // выстоял — это замок цел и хотя бы половина башен стоит
    return q.state.phase !== 'over' && q.state.stats.lost - s.stats.lost <= s.towers.length / 2;
  };
  let lo = -1, hi = LADDER.length;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (holds(LADDER[m])) lo = m; else hi = m; }
  return { foe, seed, key: add ?? magic ?? 'без ответа', m: LADDER[Math.max(0, lo)] };
}
if (process.argv[1]?.includes('answers.mjs')) {
  const a = Object.fromEntries(process.argv.slice(2).map(s => s.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1'])), n = +(a.maps ?? 12), from = +(a.from ?? 501),
    foes = a.only ? a.only.split(',') : FOES, mean = v => Math.exp(v.reduce((x, y) => x + Math.log(y), 0) / v.length), jobs = [], add = j => { for (let i = 0; i < n; i++) jobs.push({ mod: import.meta.url, seed: from + i, ...j }); };
  for (const foe of foes) {
    if (!a.matrix) add({ foe, base: WEAK[foe] });
    for (const t of TOWERS) if (a.matrix || t !== WEAK[foe]) add({ foe, base: a.matrix ? t : WEAK[foe], add: t });
    if (!a.matrix) for (const magic of SPELLS) add({ foe, base: WEAK[foe], magic });
  }
  const r = await pool(jobs), keys = [...(a.matrix ? [] : ['без ответа']), ...TOWERS, ...(a.matrix ? [] : SPELLS)];
  console.log(a.matrix ? 'оборона из одного вида: какую волну держит (1 — обычная 13-я)' : 'во сколько раз большую волну держит оборона с ответом (в первом столбце — без ответа, 1 — обычная 13-я волна)');
  console.log(''.padEnd(10), keys.map(k => k.padStart(11)).join(''));
  let bad = 0;
  for (const foe of foes) {
    const at = k => { const q = r.filter(x => x.foe === foe && x.key === k).map(x => x.m); return q.length ? mean(q) : null; }, zero = a.matrix ? 1 : at('без ответа');
    // у шамана и осадного сравниваем с тем же врагом, у каждого своя мера
    const good = keys.slice(1).filter(k => at(k) && at(k) / zero >= 1.3);
    if (!a.matrix && good.length < 2) bad++;
    console.log(foe.padEnd(10), keys.map((k, i) => { const v = at(k); return (v === null ? '—' : a.matrix || !i ? v.toFixed(2) : `×${(v / zero).toFixed(2)}`).padStart(11); }).join(''), a.matrix ? '' : `  ответов ${good.length}: ${good.join(', ')}`);
  }
  if (a.check && bad) process.exitCode = 1;
}
