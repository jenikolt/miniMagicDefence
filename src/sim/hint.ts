// Что сейчас полезнее всего: чистая логика для подсказок. Интерфейс решает, как показать; бот «по_подсказкам» играет только по ней.
import { traits } from './face';
import { bestMast } from './masts';
import { roads } from './roads';
import { BEAM, FOE, lift, reach } from './numbers';
import { TOWER_KINDS, type Cell, type Command, type Level, type Sim, type Tower, type TowerKind } from './schema';
export interface Hint {
  /** relay — призма осветит закрытые места; dark — башня в тени утёса без луча: призму не ставили или её сломали. */
  why: 'relay' | 'dark' | 'free' | 'repair' | 'cover' | 'source' | 'crystal' | 'upgrade' | 'hungry' | 'double' | 'dry' | 'wall';
  /** Готовая команда; null — совет на будущее, нажимать нечего. */
  command: Command | null;
  /** Только для wall: середина отряда у стены. */
  at?: { x: number; z: number };
  /** Только для dark: башня без луча и была ли призма раньше. */
  tower?: number;
  broken?: boolean;
}
const top = (l: Level, c: Cell) => l.layers.height[c.z * l.size + c.x],
  range = (l: Level, t: Tower) => reach(t.kind, t.level, lift(l, top(l, t.cell))),
  cover = (l: Level, gate: number, c: Cell, r: number) =>
    roads(l)[gate].way.reduce((n, p) => n + +(Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5) <= r), 0);

/** Места в поле у дорог, но не на них, в 5–10 клетках от замка: когда холмы кончились или не помогают (туман). */
const meadow = new WeakMap<Level, Cell[]>();
function fields(l: Level) {
  let out = meadow.get(l);
  if (!out) {
    const seen = new Set<number>();
    for (const { way } of roads(l))
      for (const p of way) {
        const d = Math.hypot(p.x - l.castle.x - 0.5, p.z - l.castle.z - 0.5);
        if (d < 5 || d > 10) continue;
        for (const [a, b] of [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ]) {
          const k = Math.floor(p.z + b) * l.size + Math.floor(p.x + a);
          if (l.layers.build[k] === 1 && l.layers.moveCost[k] !== 2) seen.add(k);
        }
      }
    meadow.set(l, (out = [...seen].map(k => ({ x: k % l.size, z: (k / l.size) | 0 }))));
  }
  return out;
}
/** Лучшее свободное место, куда доходит луч: видит дорогу, которую пока прикрывают хуже всего, и ту, откуда придут сейчас. */
export function bestSlot(sim: Sim, kind: TowerKind = 'spark'): Cell | null {
  const { level: l, state: s } = sim,
    held = l.gates.map((_, g) => 4 + s.towers.reduce((n, t) => n + cover(l, g, t.cell, range(l, t)) * (0.5 + t.level / 2), 0)),
    due = l.gates.map(
      (_, g) =>
        1 + 1.5 * Math.min(1.5, s.next.groups.reduce((n, q) => n + (q.gate === g ? FOE[q.kind].cost * q.count * q.power : 0), 0) / 6),
    ),
    fog = l.mission.modifiers.includes('fog');
  let best: Cell | null = null,
    v0 = 0;
  const look = (c: Cell, k: number) => {
    if ([...s.towers, ...s.relays].some(t => t.cell.x === c.x && t.cell.z === c.z)) return;
    const r = reach(kind, 1, lift(l, top(l, c))),
      v = k * l.gates.reduce((n, _, g) => n + (cover(l, g, c, r) * due[g]) / held[g], 0);
    if (v <= v0 || !sim.route(c)) return;
    v0 = v;
    best = c;
  };
  for (const h of l.hills) for (const c of h.slots) look(c, 1);
  // в тумане поле не хуже холма, иначе туда идём, когда холмов уже нет
  if (fog || !best) for (const c of fields(l)) look(c, 0.9);
  return best;
}
/** Каких башен не хватает для ровного набора на этой карте: чтобы был ответ и стае, и броне. */
export function bestKind(sim: Sim): TowerKind {
  const { towers, next } = sim.state,
    m = sim.level.mission.modifiers,
    iron = next.groups.some(g => g.kind === 'armor') || m.includes('iron'),
    wet = traits(sim.level).face === 'swamp',
    part = {
      spark: 1.2 * (m.includes('storm') ? 1.8 : 1) * (m.includes('swarm') ? 1.4 : 1) * (wet ? 1.4 : 1),
      flame: (iron ? 1.5 : 1.1) * (m.includes('storm') ? 0.7 : 1) * (m.includes('swarm') ? 0.7 : 1),
      frost: 0.6,
      // черновик: ответ на новых врагов, когда они близко
      ray: next.n > 4 ? 0.6 : 0,
      gale: next.groups.some(g => g.kind === 'flyer') || next.n > 7 ? 0.7 : 0,
      depth: next.groups.some(g => g.kind === 'digger') || next.n > 9 ? 0.6 : 0,
    } as Record<TowerKind, number>,
    lack = (k: TowerKind) => (towers.filter(t => t.kind === k).length + (k === 'frost' ? 0.6 : 0.5)) / part[k];
  return TOWER_KINDS.filter(k => part[k] > 0).sort((a, b) => lack(a) - lack(b))[0];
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
    reaching = s.towers.filter(t => far(t.cell) <= range(l, t) && sim.route(t.cell)),
    kind: TowerKind = iron ? 'flame' : 'spark',
    price = sim.price({ do: 'build', kind, cell: l.castle });
  if (price <= s.points) {
    let best: Command | null = null,
      v0 = Infinity;
    const look = (cell: Cell, field: number) => {
      const c: Command = { do: 'build', kind, cell },
        d = far(cell);
      // с запасом в полклетки: отряд растянут; поле хуже холма, вплотную к врагам — хуже всего
      if (d > reach(kind, 1, lift(l, top(l, cell))) - 0.5 || (field && d < 2.5) || d + field >= v0 || !sim.route(cell) || !sim.can(c).ok)
        return;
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
  // башня в тени без луча: призму ещё не ставили или её сломали
  const blind = s.towers.find(t => !sim.route(t.cell)),
    dark = (): Hint | null => {
      const m = blind && bestMast(sim, blind.cell),
        c: Command | null = m ? { do: 'relay', cell: m.cell } : null;
      return blind
        ? { why: 'dark', command: c && sim.can(c).ok ? c : null, tower: blind.id, broken: s.stats.relays > s.relays.length }
        : null;
    };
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
      // призма кормит соседей: её луч тоже при деле
      fed = (id: number) => s.relays.some(r => r.id === id && r.feeds.some(f => hot.some(h => h.n && h.t.id === f.tower))),
      // луч, который сейчас никому не нужен
      idle =
        s.crystals.find(c => c.tower === null) ??
        s.crystals.find(c => hot.some(h => h.t.id === c.tower && !h.n) || (s.relays.some(r => r.id === c.tower) && !fed(c.tower!)));
    const need = hot
      .filter(h => h.n > 0 && sim.route(h.t.cell) && (h.beams < 1 || (h.beams < 2 && (h.t.hungry || h.n > 2))))
      .sort((a, b) => a.beams - b.beams || +b.t.hungry - +a.t.hungry || b.n - a.n)[0];
    if (need && idle) return { why: need.beams ? 'double' : 'hungry', command: { do: 'aim', crystal: idle.id, tower: need.t.id } };
    if (wall) return { why: 'wall', command: null, at: wall.at };
    if (blind) return dark();
    return hot.filter(h => h.t.hungry && !h.beams).length > 1 ? { why: 'dry', command: null } : null;
  }
  // затишье: по порядку важности; на первое важное, до которого не хватает немного, копим
  const beams = s.crystals.length,
    want: (Hint | null)[] = [],
    hurt = s.towers.find(t => !t.hill && t.hp < t.maxHp * 0.6);
  if (blind) want.push(dark());
  if (s.crystals.some(c => c.tower === null)) want.push(build('free'));
  if (hurt) want.push({ why: 'repair', command: { do: 'repair', tower: hurt.id } });
  if (s.towers.length < beams + 2) want.push(build('cover'));
  // первая призма: башен уже хватает на волну, а хорошие холмы стоят в тени
  if (s.towers.length > 4 && s.relays.length < 1) {
    const m = bestMast(sim);
    if (m && m.lights > 1) want.push({ why: 'relay', command: { do: 'relay', cell: m.cell } });
  }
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
    if (r > 0 && r < sim.price(h.command) * 0.35) break;
  }
  // купить нечего, но почему башня молчит, сказать стоит
  return dark();
  function build(why: 'free' | 'cover'): Hint | null {
    const kind = bestKind(sim),
      cell = bestSlot(sim, kind);
    return cell && { why, command: { do: 'build', kind, cell } };
  }
}
