// Дороги врагов на пустой карте: клетки от каждого входа до стены и сколько секунд по ним идти.
import { Field } from './field';
import { FOE, WADE } from './numbers';
import type { Level } from './schema';
export interface Road {
  /** Середины клеток от входа к замку. */
  way: { x: number; z: number }[];
  /** Секунд пешком для того, чья скорость 1: делить на скорость врага. */
  time: number;
}
const known = new WeakMap<Level, Road[]>();
/** Копия карты кочующего замка → исходная. Дороги всегда считаются к первому месту замка: по ним расписаны волны, и загруженная партия обязана получить те же. */
export const origin = new WeakMap<Level, Level>();
export function roads(own: Level): Road[] {
  const l = origin.get(own) ?? own;
  let r = known.get(l);
  if (!r) {
    const f = new Field(l),
      S = l.size;
    f.build([], false);
    r = l.gates.map(g => {
      const way: Road['way'] = [];
      let time = 0,
        was = -1;
      for (let k = g.cell.z * S + g.cell.x; k >= 0; was = k, k = f.next[k]) {
        way.push({ x: (k % S) + 0.5, z: ((k / S) | 0) + 0.5 });
        if (was >= 0) time += (was % S !== k % S && ((was / S) | 0) !== ((k / S) | 0) ? 1.414 : 1) / wade(l.layers.ground[k]);
      }
      return { way, time };
    });
    known.set(l, r);
  }
  return r;
}
export const wade = (ground: number) => (ground === 3 ? WADE.swamp : ground === 4 ? WADE.ford : 1);
/** Секунд пути пехоты от каждого входа. */
export const walk = (l: Level) => roads(l).map(r => r.time / FOE.infantry.speed);
const air = new WeakMap<Level, { x: number; z: number }[][]>();
/** Прямые от входов до стены: так летят летуны и роют землекопы. */
export function lines(own: Level) {
  const l = origin.get(own) ?? own;
  let r = air.get(l);
  if (!r) {
    r = straight(l);
    air.set(l, r);
  }
  return r;
}
/** Те же прямые к замку там, где он сейчас. */
export const straight = (l: Level) =>
  l.gates.map(({ cell: g }) => {
      const n = Math.max(1, Math.round(Math.hypot(g.x - l.castle.x, g.z - l.castle.z)) - 2);
      return Array.from({ length: n }, (_, i) => ({
        x: g.x + 0.5 + ((l.castle.x - g.x) * i) / n,
        z: g.z + 0.5 + ((l.castle.z - g.z) * i) / n,
      }));
    });
