// Черновой генератор карты (владелец — геймдизайнер).
import { rng } from '../core/anim';
import { CASTLE, type Cell, type Gate, type Hill, type LayerName, type Level } from './schema';
export const LAYERS: LayerName[] = ['height', 'ground', 'moveCost', 'rock', 'build', 'decor'];
export function makeLevel(seed: number, size = 48): Level {
  const R = rng(seed),
    layers = Object.fromEntries(LAYERS.map(n => [n, new Uint8Array(size * size)])) as Level['layers'],
    m = size >> 1,
    castle = { x: m, z: m },
    hills: Hill[] = [],
    i = (x: number, z: number) => z * size + x;
  for (const [ring, n] of [
    [8.5, 4],
    [15.5, 6],
  ])
    for (let k = 0; k < n; k++) {
      const a = ((k + R() * 0.6) / n) * Math.PI * 2 + ring,
        cx = m + Math.cos(a) * ring,
        cz = m + Math.sin(a) * ring,
        h = 1 + Math.floor(R() * 3),
        r = 1.5 + R() * 1.4,
        cells: Cell[] = [];
      for (let z = 2; z < size - 2; z++)
        for (let x = 2; x < size - 2; x++) {
          const d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz) + Math.sin(x * 1.7 + z * 2.3) * 0.3;
          if (d > r + h * 0.55 || layers.height[i(x, z)]) continue;
          layers.height[i(x, z)] = Math.min(h, 1 + Math.floor((r + h * 0.55 - d) / 0.55));
          cells.push({ x, z });
        }
      const slots = cells.filter(c => layers.height[i(c.x, c.z)] === h).sort((p, q) => Math.hypot(p.x - cx, p.z - cz) - Math.hypot(q.x - cx, q.z - cz)).slice(0, 1 + Math.floor(R() * 4));
      hills.push({ cells, slots, height: h });
    }
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const k = i(x, z),
        near = Math.max(Math.abs(x - m), Math.abs(z - m)) <= (CASTLE >> 1) + 1,
        edge = Math.min(x, z, size - 1 - x, size - 1 - z) < 3;
      layers.moveCost[k] = layers.height[k] ? 255 : 1;
      layers.build[k] = layers.height[k] || near || edge ? 0 : 1;
      if (near) layers.ground[k] = 1;
      else if (R() < (edge ? 0.35 : 0.05) && !layers.height[k]) layers.decor[k] = 1 + Math.floor(R() * 3);
    }
  for (const h of hills) for (const s of h.slots) layers.build[i(s.x, s.z)] = 2;
  const gates: Gate[] = [
    { cell: { x: m, z: 0 }, side: 'n' },
    { cell: { x: size - 1, z: m }, side: 'e' },
    { cell: { x: m, z: size - 1 }, side: 's' },
    { cell: { x: 0, z: m }, side: 'w' },
  ];
  return { version: 0, seed, size, layers, castle, hills, gates, fallback: false };
}
