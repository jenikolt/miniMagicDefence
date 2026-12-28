// Где призма полезна: места на свету, откуда видно закрытые утёсами площадки. Считается один раз на карту, без построек.
import { lift, reach, RELAY } from './numbers';
import { roads } from './roads';
import { Sight } from './sight';
import type { Cell, Level, Sim } from './schema';
interface Shade {
  /** Площадки, куда луч замка не доходит. */
  dark: Cell[];
  /** Видна ли с площадки дорога: остальные освещать незачем. */
  sees: boolean[];
  /** Места призм: lights — номера освещённых площадок, d — до замка. */
  masts: { cell: Cell; lights: number[]; d: number }[];
}
const known = new WeakMap<Level, Shade>();
const far = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.z - b.z);
export function shade(l: Level): Shade {
  let r = known.get(l);
  if (r) return r;
  const sight = new Sight(l),
    dark = l.hills.flatMap(h => h.slots).filter(q => !sight.clear(l.castle, q)),
    sees = dark.map(q => {
      const h = l.hills.find(h => h.slots.includes(q))!,
        r = reach('spark', 1, lift(l, h.height));
      return roads(l).some(w => w.way.filter(p => far(p, { x: q.x + 0.5, z: q.z + 0.5 }) <= r).length > 3);
    }),
    masts: Shade['masts'] = [];
  if (dark.length)
    for (let z = 3; z < l.size - 3; z++)
      for (let x = 3; x < l.size - 3; x++) {
        const cell = { x, z };
        if (l.layers.build[z * l.size + x] !== 1 || !dark.some(q => far(q, cell) <= RELAY.reach) || !sight.clear(l.castle, cell)) continue;
        // не на пути врагов: призма хрупкая
        if (roads(l).some(w => w.way.some(p => Math.hypot(p.x - x - 0.5, p.z - z - 0.5) < 2.3))) continue;
        const lights = dark.flatMap((q, i) => (far(q, cell) <= RELAY.reach && sight.clear(cell, q) ? [i] : []));
        if (lights.length) masts.push({ cell, lights, d: far(cell, l.castle) });
      }
  known.set(l, (r = { dark, sees, masts }));
  return r;
}
/** Есть ли на карте закрытые площадки, ради которых стоит ставить призму. */
export const worthy = (l: Level) => shade(l).masts.some(m => m.lights.some(i => shade(l).sees[i]));
/** Призма стоит, а в тени ещё ни одной башни: площадка у дороги, которую она осветила. */
export function litSlot(sim: Sim): Cell | null {
  if (!sim.state.relays.length) return null;
  const { dark, sees } = shade(sim.level),
    used = (q: Cell) => sim.state.towers.some(t => t.cell.x === q.x && t.cell.z === q.z);
  return dark.some(used) ? null : (dark.find((q, i) => sees[i] && sim.route(q)) ?? null);
}
/** Лучшее место призмы сейчас: освещает больше свободных или замолчавших площадок, ближе к замку. need — непременно эту. */
export function bestMast(sim: Sim, need?: Cell): { cell: Cell; lights: number } | null {
  const { dark, sees, masts } = shade(sim.level),
    { towers, relays } = sim.state,
    same = (a: Cell, b: Cell) => a.x === b.x && a.z === b.z,
    open = dark.map((q, i) => (need || sees[i]) && !sim.route(q));
  let best: { cell: Cell; lights: number } | null = null,
    v0 = 0;
  for (const m of masts) {
    if (need && !m.lights.some(i => same(dark[i], need))) continue;
    const lights = m.lights.filter(i => open[i]).length,
      v = lights * 10 - m.d * 0.3;
    if (!lights || v <= v0 || [...towers, ...relays].some(t => same(t.cell, m.cell))) continue;
    v0 = v;
    best = { cell: m.cell, lights };
  }
  return best;
}
