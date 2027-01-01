// Что сейчас полезнее всего: чистая логика для подсказок. Интерфейс решает, как показать; бот «по_подсказкам» играет только по ней.
import { bestCast, bestPath, fitOf, lackKind, STRAIGHT, useOf } from './aid';
import { bestMast } from './masts';
import { lines, roads, straight } from './roads';
import { BEAM, FOE, lift, REACHES, reach, TURN } from './numbers';
import { type BossKind, type Cell, type Command, type Crystal, type Level, type Sim, type Tower, type TowerKind } from './schema';
export interface Hint {
  /** relay — призма на темени накормит башни или, внизу, осветит закрытые места; cast — пора колдовать; dark — башня в тени утёса без луча: призму не ставили или её сломали. */
  why: 'relay' | 'dark' | 'free' | 'repair' | 'cover' | 'source' | 'crystal' | 'upgrade' | 'hungry' | 'double' | 'dry' | 'wall' | 'cast';
  /** Готовая команда; null — совет на будущее, нажимать нечего. */
  command: Command | null;
  /** Только для wall: середина отряда у стены. */
  at?: { x: number; z: number };
  /** Только для dark: башня без луча и была ли призма раньше. */
  tower?: number;
  broken?: boolean;
  /** Покупка — подготовка к этому вожаку: он придёт на волне lordAt, и башня его берёт. */
  lord?: BossKind;
  lordAt?: number;
  /** Только для hungry: лучи башни погасил Змей, свет нужен от другого кристалла. */
  dim?: boolean;
}
/** Кристалл в силах светить: не погашен Змеем. */
const lit = (c: Crystal) => c.turning <= TURN;
const up = (sim: Sim) => sim.state.roam?.since != null;
const top = (l: Level, c: Cell) => l.layers.height[c.z * l.size + c.x],
  range = (l: Level, t: Tower) => reach(t.kind, t.level, lift(l, top(l, t.cell)), t.path),
  /** Сколько клеток пути накрывает башня: для Вихря и Глубины путь — прямая, для остальных — дорога. */
  onRoad = (l: Level, gate: number, c: Cell, r: number, kind: TowerKind) =>
    (STRAIGHT[kind] ? lines(l)[gate] : roads(l)[gate].way).reduce((n, p) => n + +(Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5) <= r), 0);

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
/** Насколько важен каждый вход: откуда сейчас идут или вот-вот придут. 1 — тихо. */
const due = (sim: Sim) =>
  sim.level.gates.map(
    (_, g) =>
      1 + 1.5 * Math.min(1.5, sim.state.next.groups.reduce((n, q) => n + (q.gate === g ? FOE[q.kind].cost * q.count * q.power : 0), 0) / 6),
  );
/** Лучшее свободное место, куда доходит луч: видит дорогу, которую пока прикрывают хуже всего, и ту, откуда придут сейчас. */
export function bestSlot(sim: Sim, kind: TowerKind = 'spark'): Cell | null {
  const { level: l, state: s } = sim,
    // замок улетел: прежние дороги пусты, врагов ждём на прямых к его новому месту
    now = up(sim) ? straight(l) : null,
    cover = now ? (_: Level, gate: number, c: Cell, r: number) => now[gate].reduce((n, p) => n + +(Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5) <= r), 0) : onRoad,
    held = l.gates.map((_, g) => 4 + s.towers.reduce((n, t) => n + cover(l, g, t.cell, range(l, t), t.kind) * (0.5 + t.level / 2), 0)),
    soon = due(sim),
    fog = l.mission.modifiers.includes('fog');
  let best: Cell | null = null,
    v0 = 0;
  const look = (c: Cell, k: number) => {
    if ([...s.towers, ...s.relays].some(t => t.cell.x === c.x && t.cell.z === c.z)) return;
    const r = reach(kind, 1, lift(l, top(l, c))),
      v = k * l.gates.reduce((n, _, g) => n + (cover(l, g, c, r, kind) * soon[g]) / held[g], 0);
    if (v <= v0 || !sim.route(c)) return;
    v0 = v;
    best = c;
  };
  for (const h of l.hills) for (const c of h.slots) look(c, 1);
  // в тумане поле не хуже холма, иначе туда идём, когда холмов уже нет
  if (fog || !best) for (const c of fields(l)) look(c, 0.9);
  return best;
}
/** Какой башни не хватает: чтобы был ответ каждому, кто идёт и вот-вот придёт. */
export const bestKind = (sim: Sim): TowerKind => lackKind(sim);

/** Отряд, который бьёт стену: с какой стороны сильнее всего и где его середина. Одиночку замок сожжёт сам. */
function siege(sim: Sim) {
  const { level: l, state: s } = sim,
    cx = l.castle.x + 0.5,
    cz = l.castle.z + 0.5,
    side = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, n: 0, force: 0, iron: 0, air: 0 }));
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
    if (e.layer === 'air') q.air += w;
  }
  const q = side.sort((a, b) => b.force - a.force)[0];
  return q.force < 2 ? null : { at: { x: q.x / q.n, z: q.z / q.n }, iron: q.iron > q.force / 2, air: q.air > q.force / 2 };
}
/** Чем помочь стене: башня, которая достаёт до отряда, иначе луч той, что уже достаёт. */
function rescue(sim: Sim, at: { x: number; z: number }, iron: boolean, air: boolean): Command | null {
  const { level: l, state: s } = sim,
    far = (c: Cell) => Math.hypot(at.x - c.x - 0.5, at.z - c.z - 0.5),
    reaching = s.towers.filter(
      t => far(t.cell) <= range(l, t) && t.kind !== 'depth' && REACHES[t.kind].includes(air ? 'air' : 'ground') && sim.route(t.cell),
    ),
    kind: TowerKind = iron ? 'ray' : 'spark',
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
  // летящему замку башни за утёсом — обычное дело
  const blind = up(sim) ? undefined : s.towers.find(t => !sim.route(t.cell)),
    dark = (): Hint | null => {
      const m = blind && bestMast(sim, blind.cell),
        c: Command | null = m ? { do: 'relay', cell: m.cell } : null;
      return blind
        ? { why: 'dark', command: c && sim.can(c).ok ? c : null, tower: blind.id, broken: s.stats.relays > s.relays.length }
        : null;
    };
  if (s.phase === 'wave') {
    // первое заклинание — раньше прочих советов, дальше — только когда оно спасает
    const aid = bestCast(sim, Object.values(s.stats.casts).some(n => n) ? 1.35 : 1);
    if (aid) return { why: 'cast', command: aid.command, at: aid.at };
    const wall = siege(sim),
      help = wall && rescue(sim, wall.at, wall.iron, wall.air);
    if (wall && help) return { why: 'wall', command: help, at: wall.at };
    const heat = (t: Tower) => {
        const r = range(l, t);
        let n = 0;
        for (const e of s.enemies)
          if (REACHES[t.kind].includes(e.layer) && Math.hypot(e.x - t.cell.x - 0.5, e.z - t.cell.z - 0.5) <= r + 0.8)
            n += FOE[e.kind].cost * e.power * Math.min(1.2, fitOf(t, e.kind));
        return n;
      },
      hot = s.towers.map(t => {
        // погашенный Змеем кристалл не светит, хоть и повёрнут сюда
        const all = s.crystals.filter(c => c.tower === t.id),
          own = all.filter(lit).length;
        return { t, n: t.numb > 0 ? 0 : heat(t), own, dim: all.length > own, beams: own + s.relays.filter(r => r.feeds.some(f => f.tower === t.id)).length };
      }),
      // призма кормит соседей: её луч тоже при деле
      fed = (id: number) => s.relays.some(r => r.id === id && r.feeds.some(f => hot.some(h => h.n && h.t.id === f.tower))),
      // луч, который сейчас никому не нужен
      idle =
        s.crystals.find(c => c.tower === null && lit(c)) ??
        s.crystals.find(c => lit(c) && (hot.some(h => h.t.id === c.tower && !h.n) || (s.relays.some(r => r.id === c.tower) && !fed(c.tower!))));
    const need = hot
      .filter(h => h.n > 0 && sim.route(h.t.cell) && (h.beams < 1 || (h.beams < 2 && (h.t.hungry || h.n > 2))))
      .sort((a, b) => a.beams - b.beams || +b.t.hungry - +a.t.hungry || b.n - a.n)[0];
    // без луча вовсе: взять у того, у кого их два или почти тихо
    const spare =
      need && !need.beams && !idle
        ? hot.filter(h => h.own && (h.beams > 1 || h.n < need.n / 3)).sort((a, b) => a.n / a.beams - b.n / b.beams)[0]
        : null;
    const from = idle ?? (spare ? s.crystals.find(c => c.tower === spare.t.id && lit(c)) : undefined);
    if (need && from) return { why: need.beams ? 'double' : 'hungry', command: { do: 'aim', crystal: from.id, tower: need.t.id }, ...(need.dim && !need.beams ? { dim: true } : {}) };
    if (wall) return { why: 'wall', command: null, at: wall.at };
    if (blind) return dark();
    if (hot.filter(h => h.t.hungry && !h.beams).length > 1) return { why: 'dry', command: null };
  }
  // в спокойную минуту боя очки тоже можно потратить
  return shop();

  /** Покупки: чем меньше число, тем важнее. На первое важное, до которого не хватает немного, копим. */
  function shop(): Hint | null {
    const beams = s.crystals.length,
      n = s.towers.length,
      want: [number, Hint][] = [],
      add = (k: number, h: Hint | null) => h?.command && want.push([k && k * sim.price(h.command), h]),
      use = useOf(sim),
      soon = due(sim),
      calm = soon.reduce((a, b) => a + b, 0) / soon.length;
    if (blind) add(0, dark());
    if (s.crystals.some(c => c.tower === null)) add(0, build('free'));
    if (s.phase === 'calm')
      for (const t of [...s.towers, ...s.relays])
        if (t.hp < t.maxHp * 0.6) add(0, { why: 'repair', command: { do: 'repair', tower: t.id } });
    if (n < 26) add(n < 4 ? 0 : n < beams * 1.6 ? 0.6 : n < beams * 2.4 ? 1.1 : 2.2, build('cover'));
    if (n > 3) {
      const m = bestMast(sim);
      if (m && (m.feeds || (m.lights > 1 && !s.relays.length)))
        add(m.feeds ? 1.6 / m.feeds : 1.3, { why: 'relay', command: { do: 'relay', cell: m.cell } });
      add(s.source.rate < beams * BEAM * 0.85 ? 0.45 : s.source.rate < beams * BEAM * 1.05 ? 1 : 3, {
        why: 'source',
        command: { do: 'source' },
      });
      if (beams < 8) add(n > beams * 1.4 ? 0.5 : 1, { why: 'crystal', command: { do: 'crystal' } });
      for (const t of s.towers) {
        // башня из старой партии: путь даром
        if (t.level > 2 && !t.path) add(0, { why: 'upgrade', command: { do: 'upgrade', tower: t.id, path: bestPath(sim, t) } });
        const fit = use(t),
          road = l.gates.reduce((a, _, g) => a + (onRoad(l, g, t.cell, range(l, t), t.kind) * soon[g]) / calm, 0) / 10;
        add((t.level > 2 ? 1.36 : 0.8) / Math.max(0.3, fit) / (0.6 + Math.min(1, road)), {
          why: 'upgrade',
          command: { do: 'upgrade', tower: t.id, ...(t.level === 2 ? { path: bestPath(sim, t) } : {}) },
        });
      }
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, h] of want) {
      const price = sim.price(h.command!),
        lack = price - s.points;
      if (lack <= 0 && sim.can(h.command!).ok) return lordly(h);
      if (lack > 0 && lack < price * 0.35) break;
    }
    // купить нечего, но почему башня молчит, сказать стоит
    return dark();
  }
  /** Покупка кстати перед вожаком ближайших двух волн: сказать, к кому готовимся. */
  function lordly(h: Hint): Hint {
    const c = h.command!,
      t = c.do === 'build' ? { kind: c.kind, path: null } : c.do === 'upgrade' ? { kind: s.towers.find(q => q.id === c.tower)!.kind, path: c.path ?? null } : null;
    if (t)
      for (const n of [s.next.n, s.next.n + 1])
        for (const lord of sim.bosses(n)) if (fitOf(t, lord) >= 0.5) return { ...h, lord, lordAt: n };
    return h;
  }
  function build(why: 'free' | 'cover'): Hint | null {
    const kind = bestKind(sim),
      cell = bestSlot(sim, kind);
    return cell && { why, command: { do: 'build', kind, cell } };
  }
}
