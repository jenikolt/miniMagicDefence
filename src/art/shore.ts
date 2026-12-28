// Линия берега: близнец полей из шейдера (glsl-wet.ts, HASH из glsl-ground.ts). Менять вместе.
import type { Level } from '../sim/schema';
const aH = (x: number, y: number, s: number) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974711)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) & 65535) / 65536;
};
const aN = (x: number, y: number, s: number) => {
  const a = Math.floor(x),
    b = Math.floor(y);
  let u = x - a,
    v = y - b;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return (aH(a, b, s) * (1 - u) + aH(a + 1, b, s) * u) * (1 - v) + (aH(a, b + 1, s) * (1 - u) + aH(a + 1, b + 1, s) * u) * v;
};
const field = (l: Level, a: number, b: number, x: number, z: number) => {
  const n = l.size,
    g = l.layers.ground,
    i = Math.floor(x - 0.5),
    j = Math.floor(z - 0.5),
    f = x - 0.5 - i,
    h = z - 0.5 - j,
    lim = (v: number) => Math.min(n - 1, Math.max(0, v)),
    at = (p: number, q: number) => {
      const k = g[lim(q) * n + lim(p)];
      return +(k === a || k === b);
    };
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - h) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * h - 0.5 + (aN(x * 1.7, z * 1.7, 101) * 0.7 + aN(x * 4.3, z * 4.3, 102) * 0.3 - 0.5) * 0.5;
};
/** Больше 0 — вода или брод, меньше 0 — суша; величина примерно в клетках от берега, насыщается около ±0.5. За картой — как у крайней клетки. */
export const wetAt = (l: Level) => (x: number, z: number) => field(l, 2, 4, x, z);
/** То же для болота. */
export const bogAt = (l: Level) => (x: number, z: number) => field(l, 3, 3, x, z);
