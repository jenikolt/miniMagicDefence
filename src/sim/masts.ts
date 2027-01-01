// Где призма полезна: места на свету, откуда видно закрытые утёсами площадки. Считается один раз на карту, без построек.
import { CREST, lift, reach, RELAY } from './numbers';
import { roads } from './roads';
import { Sight } from './sight';
import type { Cell, Level, Sim, State } from './schema';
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
/** Пора ли вести игрока на темя утёса: рядом с ним уже есть кого кормить. Призму внизу предложит обычный совет. */
export const promising = (s: State, l: Level) =>
  l.hills.some(h => h.crest && s.towers.filter(t => far(t.cell, h.crest!) <= CREST.reach).length > 1);
/** Лучшее свободное темя: чем больше башен оно накормит, тем лучше. */
function bestCrest(sim: Sim, least: number) {
  const { relays } = sim.state;
  let best: { cell: Cell; lights: number; feeds: number } | null = null;
  for (const { crest } of sim.level.hills) {
    if (!crest || relays.some(r => r.cell.x === crest.x && r.cell.z === crest.z)) continue;
    const feeds = sim.relayAt(crest).feeds.filter(id => !relays.some(r => r.crest && r.feeds.some(f => f.tower === id))).length;
    if (feeds >= least && feeds > (best?.feeds ?? 0)) best = { cell: crest, lights: 0, feeds };
  }
  return best;
}
/** Призма стоит, а в тени ещё ни одной башни: площадка у дороги, которую она осветила. */
export function litSlot(sim: Sim): Cell | null {
  if (!sim.state.relays.length || sim.state.roam?.since != null) return null;
  const { dark, sees } = shade(sim.level),
    used = (q: Cell) => sim.state.towers.some(t => t.cell.x === q.x && t.cell.z === q.z);
  return dark.some(used) ? null : (dark.find((q, i) => sees[i] && sim.route(q)) ?? null);
}
/** Лучшее место призмы сейчас: темя, если накормит хотя бы две башни, иначе — откуда видно больше закрытых площадок. need — осветить непременно эту. */
export function bestMast(sim: Sim, need?: Cell): { cell: Cell; lights: number; feeds?: number } | null {
  const peak = need ? null : bestCrest(sim, 2);
  // тени посчитаны от первого места замка: улетевшему подсказываем только темя, оно светит само
  if (peak || sim.state.roam?.since != null) return peak;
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
