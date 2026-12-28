// Что сейчас полезнее всего: чистая логика для подсказок. Интерфейс решает, как показать; бот «по_подсказкам» играет только по ней.
import { Field } from './field';
import { BEAM, FOE, reach } from './numbers';
import type { Cell, Command, Level, Sim, Tower, TowerKind } from './schema';
export interface Hint {
  why: 'free' | 'repair' | 'cover' | 'source' | 'crystal' | 'upgrade' | 'hungry' | 'double' | 'dry' | 'wall';
  /** Готовая команда; null — совет на будущее, нажимать нечего. */
  command: Command | null;
  /** Только для wall: середина отряда у стены. */
  at?: { x: number; z: number };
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

/** Отряд, который бьёт стену: с какой стороны сильнее всего и где его середина. Одиночку замок сожжёт сам. */
function siege(sim: Sim) {
  const { level: l, state: s } = sim,
    cx = l.castle.x + 0.5,
    cz = l.castle.z + 0.5,
    side = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, n: 0, force: 0, iron: 0 }));
  for (const e of s.enemies) {
    if (e.prey !== 'castle') continue;
    const dx = e.x - cx,
      dz = e.z - cz,
      q = side[Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 0 : 1) : dz > 0 ? 2 : 3],
      w = FOE[e.kind].cost * e.power;
    q.x += e.x;
    q.z += e.z;
    q.n++;
    q.force += w;
    if (e.kind === 'armor') q.iron += w;
  }
  const q = side.sort((a, b) => b.force - a.force)[0];
  return q.force < 2 ? null : { at: { x: q.x / q.n, z: q.z / q.n }, iron: q.iron > q.force / 2 };
}
/** Чем помочь стене: башня, которая достаёт до отряда, иначе луч той, что уже достаёт. */
function rescue(sim: Sim, at: { x: number; z: number }, iron: boolean): Command | null {
  const { level: l, state: s } = sim,
    far = (c: Cell) => Math.hypot(at.x - c.x - 0.5, at.z - c.z - 0.5),
    reaching = s.towers.filter(t => far(t.cell) <= range(l, t)),
    kind: TowerKind = iron ? 'flame' : 'spark',
    price = sim.price({ do: 'build', kind, cell: l.castle });
  if (price <= s.points) {
    let best: Command | null = null,
      v0 = Infinity;
    const look = (cell: Cell, field: number) => {
      const c: Command = { do: 'build', kind, cell },
        d = far(cell);
      // с запасом в полклетки: отряд растянут; поле хуже холма, вплотную к врагам — хуже всего
      if (d > reach(kind, 1, top(l, cell)) - 0.5 || (field && d < 2.5) || d + field >= v0 || !sim.can(c).ok) return;
      v0 = d + field;
      best = c;
    };
    for (const h of l.hills) for (const c of h.slots) look(c, 0);
    if (!best)
      for (let z = Math.floor(at.z) - 4; z <= at.z + 4; z++)
        for (let x = Math.floor(at.x) - 4; x <= at.x + 4; x++) if (l.layers.build[z * l.size + x] === 1) look({ x, z }, 10);
    if (best) return best;
  }
  // луч берём у того, кто до стены не достаёт, прежде всего у молчащего без дела
  const beams = (id: number) => s.crystals.filter(c => c.tower === id).length,
    need = reaching.filter(t => beams(t.id) < 2).sort((a, b) => beams(a.id) - beams(b.id) || a.mana / a.maxMana - b.mana / b.maxMana)[0],
    spare = s.crystals
      .filter(c => !reaching.some(t => t.id === c.tower))
      .sort((a, b) => +(a.tower !== null) - +(b.tower !== null) || a.flow - b.flow)[0];
  return need && spare ? { do: 'aim', crystal: spare.id, tower: need.id } : null;
}

export function hint(sim: Sim): Hint | null {
  const { level: l, state: s } = sim;
  if (s.phase === 'over' || (!s.towers.length && s.phase === 'calm')) return s.phase === 'calm' ? build('free') : null;
  if (s.phase === 'wave') {
    const wall = siege(sim),
      help = wall && rescue(sim, wall.at, wall.iron);
    if (wall && help) return { why: 'wall', command: help, at: wall.at };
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
    if (wall) return { why: 'wall', command: null, at: wall.at };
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
