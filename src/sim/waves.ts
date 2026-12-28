// Волны: бюджет, направления, порядок подхода.
import { FOE, roll } from './numbers';
import type { EnemyKind, Level, State, WavePlan } from './schema';
/** Сначала волны растут быстро (игрок застраивается), потом ровно на 15 %. */
export const GROWTH = 1.15;
const RUSH = 0.26;
export function budget(n: number) {
  let b = 6.8;
  for (let i = 1; i < n; i++) b *= GROWTH + RUSH * Math.pow(0.87, i - 1);
  return b;
}
/** Больше стольких в отряде — дальше растёт в основном сила, а не число. */
const CROWD = 12;

/** Следующая волна. Отряды перечислены в том порядке, в каком они подойдут к замку. */
export function planWave(s: State, level: Level): WavePlan {
  const n = s.wave + 1,
    gates = level.gates.length,
    last = s.next?.groups ?? [],
    report = s.stats.reports.at(-1),
    B = budget(n),
    pick = (ban: number[]) => {
      // туда, где вчера прорвались, идут охотнее; одно и то же направление дважды подряд не главное
      const w = level.gates.map((g, i) =>
          ban.includes(i) ? 0 : 1 + (report?.castleLost ? Math.min(2, (4 * s.stats.breach[g.side]) / (1 + sum(s.stats.breach))) : 0),
        ),
        all = w.reduce((a, b) => a + b, 0);
      let r = roll(s) * all;
      for (let i = 0; i < gates; i++) if ((r -= w[i]) < 0) return i;
      return w.findIndex(v => v > 0);
    },
    groups: WavePlan['groups'] = [],
    add = (kind: EnemyKind, share: number, gate: number) => {
      const raw = (share * B) / FOE[kind].cost,
        crowd = kind === 'armor' ? CROWD / 2 : kind === 'pack' ? CROWD * 1.5 : CROWD,
        count = Math.max(1, Math.round(raw <= crowd ? raw : crowd * Math.pow(raw / crowd, 0.6)));
      groups.push({ kind, count, gate, power: Math.max(1, +(raw / count).toFixed(2)) });
    },
    main = pick(last.length ? [last[0].gate] : []);
  if (n === 1) add('infantry', 1, main);
  else if (n === 2) {
    add('infantry', 0.5, main);
    add('infantry', 0.5, pick([main]));
  } else if (n === 3) {
    add('infantry', 0.55, main);
    add('pack', 0.45, pick([main]));
  } else if (n === 5) {
    add('infantry', 0.6, main);
    add('armor', 0.32, pick([main]));
  } else {
    const parts = Math.min(5, 2 + (n > 5 ? 1 : 0) + (n > 11 ? 1 : 0) + (n > 17 ? 1 : 0) - (roll(s) < 0.25 ? 1 : 0)),
      // у волны есть лицо: орда, свора или железо
      face = roll(s),
      kinds: [EnemyKind, number][] = [
        ['infantry', face < 0.4 ? 0.6 : 0.3],
        ['pack', face >= 0.4 && face < 0.7 ? 0.6 : 0.28],
        ['armor', n < 5 ? 0 : face >= 0.7 ? 0.6 : 0.28],
      ],
      total = kinds.reduce((a, k) => a + k[1], 0),
      share = Array.from({ length: parts }, () => 0.7 + roll(s) * 0.6),
      all = share.reduce((a, b) => a + b, 0);
    let prev = -1,
      was: EnemyKind | null = null;
    for (let i = 0; i < parts; i++) {
      let r = roll(s) * total,
        kind: EnemyKind = 'infantry';
      for (const [k, w] of kinds)
        if ((r -= w) < 0) {
          kind = k;
          break;
        }
      if (kind === was && parts === 2) kind = kind === 'pack' ? 'infantry' : 'pack';
      const gate = i ? pick([prev]) : main;
      add(kind, share[i] / all, gate);
      prev = gate;
      was = kind;
    }
  }
  return { n, groups };
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

/** Расписание выхода: быстрых выпускают позже, чтобы отряды подошли по порядку. */
export function schedule(s: State, plan: WavePlan): State['queue'] {
  const way = 22,
    out: State['queue'] = [];
  let arrive = 0,
    first = Infinity;
  for (const [i, g] of plan.groups.entries()) {
    const f = FOE[g.kind];
    // каждый третий раз отряды сходятся клещами, почти разом
    if (i) arrive += plan.n > 4 && roll(s) < 0.3 ? 2 : 9 + roll(s) * 4;
    const start = arrive - way / f.speed,
      gap = Math.min(g.kind === 'pack' ? 0.3 : g.kind === 'armor' ? 1.3 : 0.65, 9 / g.count);
    first = Math.min(first, start);
    for (let k = 0; k < g.count; k++) out.push({ at: start + k * gap, kind: g.kind, gate: g.gate, power: g.power });
  }
  for (const q of out) q.at = s.time + 0.5 + q.at - first;
  return out.sort((a, b) => a.at - b.at);
}
