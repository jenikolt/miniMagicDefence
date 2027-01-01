// Волны: бюджет, направления, порядок подхода.
import { BOSS, DIGGER, FOE, ROAM, SINCE, climate, roll, type Climate } from './numbers';
import { bossesOf, isBoss } from './bosses';
import { roads } from './roads';
import { learnt } from './roam';
import { CASTLE, type EnemyKind, type Level, type State, type TroopKind, type WavePlan } from './schema';
/** Сначала волны растут быстро (игрок застраивается), к двенадцатой — ещё раз (приходят новые враги, а улучшения уже по карману), потом ровно.
 * hump — прибавка к росту вокруг волны at, шириной wide; swell — какой частью прибавки растёт число, остальное — сила каждого. */
export const WAVE = { start: 8, growth: 1.185, rush: 0.33, calm: 0.8, hump: 0.97, at: 7, wide: 2.8, swell: 0.42 };
export function budget(n: number, W = WAVE) {
  let b = W.start;
  for (let i = 1; i < n; i++) b *= W.growth + W.rush * Math.pow(W.calm, i - 1) + W.hump * Math.exp(-(((i - W.at) / W.wide) ** 2));
  return b;
}
/** Волны до пятой итерации: слабее втрое, потому что башни были без путей и стихий земли. */
const WAVE_3 = { ...WAVE, growth: 1.17, hump: 0.78, at: 6, wide: 1.9 };
/** Последняя волна, сыгранная по старым правилам: здоровье замка тогда не записывали (−1). 0 — партия новая. */
export const oldWaves = (s: State) => s.stats.reports.reduce((n, r) => (r.hp < 0 ? r.n : n), 0);
/** Погода и стихия земли для этой партии. Партии прошлой версии чужая земля башен не ослабляет: их ставили, не зная о ней. */
export function climateOf(l: Level, s: State): Climate {
  const c = climate(l);
  return oldWaves(s) ? { ...c, power: Object.fromEntries(Object.entries(c.power).map(([k, v]) => [k, Math.max(1, v)])) as Climate['power'] } : c;
}
/** Партия прошлой версии не должна пасть на первой же волне: новые волны набирают силу за EASE волн. */
const EASE = 15;
export function budgetOf(s: State, n: number) {
  const old = oldWaves(s),
    k = old ? Math.min(1, Math.max(0, n - old) / EASE) : 1;
  return k < 1 ? Math.pow(budget(n), k) * Math.pow(budget(n, WAVE_3), 1 - k) : budget(n);
}
/** Больше стольких в отряде — дальше растёт в основном сила, а не число. */
const CROWD: Record<TroopKind, number> = { infantry: 12, pack: 18, armor: 6, flyer: 11, digger: 8, siege: 4, leech: 7, shaman: 4 };

/** Отряд одного вида на столько бюджета. */
export function squad(kind: EnemyKind, budget: number, gate: number): WavePlan['groups'][number] {
  const raw = budget / FOE[kind].cost;
  // вожак всегда один: бюджет уходит в его силу
  if (isBoss(kind)) return { kind, count: 1, gate, power: Math.max(1, +raw.toFixed(2)) };
  const crowd = CROWD[kind],
    count = Math.max(1, Math.round(raw <= crowd ? raw : crowd * Math.pow(raw / crowd, WAVE.swell)));
  return { kind, count, gate, power: Math.max(1, +(raw / count).toFixed(2)) };
}
/** Следующая волна. Отряды перечислены в том порядке, в каком они подойдут к замку. */
export function planWave(s: State, level: Level): WavePlan {
  const n = s.wave + 1,
    gates = level.gates.length,
    last = s.next?.groups ?? [],
    report = s.stats.reports.at(-1),
    B = budgetOf(s, n) * level.mission.waves,
    want = level.mission.enemyWeights,
    // новые враги приходят по одному; в железный поход латники раньше
    iron = want.armor > 1.5 ? 3 : 5,
    // перекос состава набирает силу к десятой волне: сначала игрок должен успеть найти ответ
    lean = (k: TroopKind) => 1 + (want[k] - 1) * Math.min(1, Math.max(0.25, (n - 2) / 8)),
    pick = (ban: number[]) => {
      // туда, где вчера прорвались, идут охотнее; одно и то же направление дважды подряд не главное
      const w = level.gates.map((g, i) =>
          ban.includes(i) ? 0 : 1 + (report?.castleLost ? Math.min(2, (4 * s.stats.breach[g.side]) / (1 + sum(s.stats.breach))) : 0),
        ),
        all = w.reduce((a, b) => a + b, 0);
      let r = roll(s) * all;
      for (let i = 0; i < gates; i++) if ((r -= w[i]) < 0) return i;
      return Math.max(
        0,
        w.findIndex(v => v > 0),
      );
    },
    // замок в воздухе: ближний бой уходит, его долю забирают летуны и осадные
    k = learnt(s, level, n),
    groups: WavePlan['groups'] = [],
    add = (kind: EnemyKind, share: number, gate: number) => groups.push(squad(kind, share * B, gate)),
    main = pick(last.length ? [last[0].gate] : []),
    lords = bossesOf(level, n),
    // вожак забирает часть бюджета волны, остальное — его войско
    rest = 1 - lords.length * (lords.length > 1 ? BOSS.duo : BOSS.share);
  if (n === 1) add('infantry', 1, main);
  else if (n === 2) {
    add('infantry', 0.5, main);
    add('infantry', 0.5, pick([main]));
  } else if (n === 3) {
    add('infantry', 0.55, main);
    // первые латники — один-два: дошли до голой стены, но замок устоял
    if (iron === 3) add('armor', 0.25, pick([main]));
    else add('pack', want.pack > 1.5 ? 0.6 : 0.45, pick([main]));
  } else if (n === 4 && iron === 3) {
    add('infantry', 0.5, main);
    add('pack', 0.4, pick([main]));
  } else if (n === 5 && iron === 5) {
    add('infantry', 0.6, main);
    add('armor', 0.27, pick([main]));
  } else {
    const parts = Math.min(5, 2 + (n > 5 ? 1 : 0) + (n > 11 ? 1 : 0) + (n > 17 ? 1 : 0)),
      // у волны есть лицо: орда, свора или железо
      face = roll(s),
      kinds: [TroopKind, number][] = [
        ['infantry', lean('infantry') * (face < 0.4 ? 0.6 : 0.3)],
        ['pack', lean('pack') * (face >= 0.4 && face < 0.7 ? 0.6 : 0.28) * (1 - k)],
        ['armor', n < iron ? 0 : lean('armor') * (face >= 0.7 ? 0.6 : 0.28) * (1 - k)],
        ...(['flyer', 'digger', 'siege', 'leech', 'shaman'] as const).map((q): [TroopKind, number] => [
          q,
          n < (k && q === 'siege' ? ROAM.siege : SINCE[q]) ? 0 : want[q] * (q === 'shaman' ? 0.12 : 0.2) + (q === 'flyer' || q === 'siege' ? 0.35 * k : 0),
        ]),
      ],
      // первая встреча: новый враг приходит непременно, одним отрядом
      fresh = kinds.map(k => k[0]).find(k => SINCE[k] === n && SINCE[k] > 5),
      total = kinds.reduce((a, k) => a + k[1], 0),
      share = Array.from({ length: parts }, () => 0.85 + roll(s) * 0.3),
      all = share.reduce((a, b) => a + b, 0);
    let prev = -1,
      was: TroopKind | null = null;
    for (let i = 0; i < parts; i++) {
      let r = roll(s) * total,
        kind: TroopKind = 'infantry';
      for (const [k, w] of kinds)
        if ((r -= w) < 0) {
          kind = k;
          break;
        }
      // до зрелой обороны латники не идут со всех сторон разом: иначе партию решает жребий
      if (kind === 'armor' && groups.filter(g => g.kind === 'armor').length >= 1 + +(want.armor > 1.5) + (n > 12 ? 2 : 0))
        kind = 'infantry';
      // два отряда одного вида — характер волны, три — уже жребий
      const many = (k: TroopKind) => groups.filter(g => g.kind === k).length > 1;
      if (many(kind)) kind = (k ? (['infantry', 'flyer', 'siege', 'leech', 'digger'] as const) : (['infantry', 'pack', 'armor'] as const)).find(q => !many(q))!;
      if (fresh && i === 1) kind = fresh;
      else if (kind === was && parts === 2) kind = kind === 'pack' ? 'infantry' : 'pack';
      // волна обходит все стороны: втрое больше с одной, чем с другой, — тоже жребий
      const full = level.gates.flatMap((_, g) => (groups.filter(q => q.gate === g).length >= Math.ceil(parts / gates) ? [g] : [])),
        gate = i ? pick([prev, ...full]) : main;
      // знакомство с новым врагом — не экзамен: его отряд вдвое меньше
      add(kind, (share[i] / all) * rest * (kind === fresh ? 0.55 : 1), gate);
      // вожак идёт за первым отрядом, второй — с другой стороны
      if (lords[i]) add(lords[i], lords.length > 1 ? BOSS.duo : BOSS.share, gate);
      prev = gate;
      was = kind;
    }
  }
  return { n, groups };
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

/** Расписание выхода: быстрых выпускают позже, чтобы отряды подошли по порядку. */
export function schedule(s: State, plan: WavePlan, level: Level): State['queue'] {
  const ways = roads(level),
    out: State['queue'] = [];
  let arrive = 0,
    pincer = false,
    first = Infinity;
  for (const [i, g] of plan.groups.entries()) {
    const f = FOE[g.kind];
    // иногда два отряда сходятся клещами, почти разом, но не больше раза за волну
    const both: boolean = roll(s) < 0.3 && plan.n > 4 && !pincer;
    if (i) arrive += both ? 2.5 : 10 + roll(s) * 3;
    pincer ||= both && i > 0;
    // летуны и землекопы идут напрямик, а землекоп ещё и роет вверх
    const { cell } = level.gates[g.gate],
      straight = Math.hypot(cell.x - level.castle.x, cell.z - level.castle.z) - CASTLE / 2,
      way = f.layer === 'ground' ? ways[g.gate].time : straight + (f.layer === 'under' ? DIGGER.rise * f.speed : 0),
      start = arrive - way / f.speed,
      gap = Math.min(g.kind === 'pack' ? 0.3 : g.kind === 'armor' ? 1.3 : 0.65, 9 / g.count);
    first = Math.min(first, start);
    for (let k = 0; k < g.count; k++) out.push({ at: start + k * gap, kind: g.kind, gate: g.gate, power: g.power });
  }
  for (const q of out) q.at = s.time + 0.5 + q.at - first;
  return out.sort((a, b) => a.at - b.at);
}
