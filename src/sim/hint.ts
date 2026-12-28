// Что сейчас полезнее всего: чистая логика для подсказок. Интерфейс решает, как показать; бот «по_подсказкам» играет только по ней.
import { Field } from './field';
import { BEAM, FOE, reach } from './numbers';
import type { Cell, Command, Level, Sim, Tower, TowerKind } from './schema';
export interface Hint {
  why: 'free' | 'repair' | 'cover' | 'source' | 'crystal' | 'upgrade' | 'hungry' | 'double' | 'dry';
  /** Готовая команда; null — совет на будущее, нажимать нечего. */
  command: Command | null;
}
const roads = new WeakMap<Level, { x: number; z: number }[][]>();
/** Дороги врагов от каждого входа, середины клеток. */
function routes(l: Level) {
  let r = roads.get(l);
  if (!r) {
    const f = new Field(l);
    f.build([]);
    r = l.gates.map(g => {
      const out: { x: number; z: number }[] = [];
      for (let k = g.cell.z * l.size + g.cell.x; k >= 0; k = f.next[k]) out.push({ x: (k % l.size) + 0.5, z: ((k / l.size) | 0) + 0.5 });
      return out;
    });
    roads.set(l, r);
  }
  return r;
}
const top = (l: Level, c: Cell) => l.layers.height[c.z * l.size + c.x],
  range = (l: Level, t: Tower) => reach(t.kind, t.level, top(l, t.cell)),
  cover = (l: Level, gate: number, c: Cell, r: number) =>
    routes(l)[gate].reduce((n, p) => n + +(Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5) <= r), 0);

/** Лучшее свободное место на холме: видит дорогу, которую пока прикрывают хуже всего, и ту, откуда придут сейчас. */
export function bestSlot(sim: Sim, kind: TowerKind = 'spark'): Cell | null {
  const { level: l, state: s } = sim,
    held = l.gates.map((_, g) => 4 + s.towers.reduce((n, t) => n + cover(l, g, t.cell, range(l, t)) * (0.5 + t.level / 2), 0)),
    due = l.gates.map(
      (_, g) =>
        1 + 1.5 * Math.min(1.5, s.next.groups.reduce((n, q) => n + (q.gate === g ? FOE[q.kind].cost * q.count * q.power : 0), 0) / 6),
    );
  let best: Cell | null = null,
    v0 = -1;
  for (const h of l.hills)
    for (const c of h.slots) {
      if (s.towers.some(t => t.cell.x === c.x && t.cell.z === c.z)) continue;
      const v = l.gates.reduce((n, _, g) => n + (cover(l, g, c, reach(kind, 1, h.height)) * due[g]) / held[g], 0);
      if (v > v0) {
        v0 = v;
        best = c;
      }
    }
  return best;
}
/** Каких башен не хватает для ровного набора: чтобы был ответ и стае, и броне. */
export function bestKind(sim: Sim): TowerKind {
  const { towers, next } = sim.state,
    iron = next.groups.some(g => g.kind === 'armor'),
    part = { spark: 1.2, flame: iron ? 1.5 : 1.1, frost: 0.5 },
    lack = (k: TowerKind) => (towers.filter(t => t.kind === k).length + (k === 'frost' ? 0.6 : 0.5)) / part[k];
  return (['spark', 'flame', 'frost'] as TowerKind[]).sort((a, b) => lack(a) - lack(b))[0];
}

export function hint(sim: Sim): Hint | null {
  const { level: l, state: s } = sim;
  if (s.phase === 'over' || !s.towers.length) return s.phase === 'calm' ? build('free') : null;
  if (s.phase === 'wave') {
    const heat = (t: Tower) => {
        const r = range(l, t);
        let n = 0;
        for (const e of s.enemies) if (Math.hypot(e.x - t.cell.x - 0.5, e.z - t.cell.z - 0.5) <= r + 0.8) n += FOE[e.kind].cost * e.power;
        return n;
      },
      hot = s.towers.map(t => ({ t, n: heat(t), beams: s.crystals.filter(c => c.tower === t.id).length })),
      // луч, который сейчас никому не нужен
      idle = s.crystals.find(c => c.tower === null) ?? s.crystals.find(c => hot.some(h => h.t.id === c.tower && !h.n));
    const need = hot
      .filter(h => h.n > 0 && (h.beams < 1 || (h.beams < 2 && (h.t.hungry || h.n > 2))))
      .sort((a, b) => a.beams - b.beams || +b.t.hungry - +a.t.hungry || b.n - a.n)[0];
    if (need && idle) return { why: need.beams ? 'double' : 'hungry', command: { do: 'aim', crystal: idle.id, tower: need.t.id } };
    return hot.filter(h => h.t.hungry && !h.beams).length > 1 ? { why: 'dry', command: null } : null;
  }
  // затишье: по порядку важности; на первое важное, до которого не хватает немного, копим
  const beams = s.crystals.length,
    want: (Hint | null)[] = [],
    hurt = s.towers.find(t => !t.hill && t.hp < t.maxHp * 0.6);
  if (s.crystals.some(c => c.tower === null)) want.push(build('free'));
  if (hurt) want.push({ why: 'repair', command: { do: 'repair', tower: hurt.id } });
  if (s.towers.length < beams + 2) want.push(build('cover'));
  if (beams * BEAM * 0.8 > s.source.rate) want.push({ why: 'source', command: { do: 'source' } });
  const weak = [...s.towers].sort(
    (a, b) => sim.price({ do: 'upgrade', tower: a.id }) - sim.price({ do: 'upgrade', tower: b.id }) || b.kills - a.kills,
  )[0];
  const up: Hint = { why: 'upgrade', command: { do: 'upgrade', tower: weak.id } },
    level = s.towers.reduce((n, t) => n + t.level, 0) / s.towers.length;
  if (level < 1 + beams * 0.22) want.push(up);
  if (beams < 8) want.push({ why: 'crystal', command: { do: 'crystal' } });
  want.push(up);
  for (const h of want) {
    if (!h?.command) continue;
    const r = sim.price(h.command) - s.points;
    if (r <= 0 && sim.can(h.command).ok) return h;
    if (r > 0 && r < sim.price(h.command) * 0.35) return null;
  }
  return null;
  function build(why: 'free' | 'cover'): Hint | null {
    const kind = bestKind(sim),
      cell = bestSlot(sim, kind);
    return cell && { why, command: { do: 'build', kind, cell } };
  }
}
