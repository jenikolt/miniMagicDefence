// Форма земли: карта уровня и её продолжение за краем. Только числа, без three.js.
// Сзади (−X, −Z: верх экрана) склоны поднимаются, спереди (+X, +Z) земля уступами уходит в туман, чтобы ничто не закрывало бой.
import type { Gate, Level } from '../sim/schema';
import { clamp } from '../core/anim';

/** Клеток земли за краем карты. */
export const PAD = 16;
/** Делений клетки для троп и мостовой. */
export const SUB = 4;

export const hash = (x: number, z: number, s = 0) => {
  let h = Math.imul(Math.round(x * 64) ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(Math.round(z * 64) + s * 7919, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
export function noise(x: number, z: number, s = 0) {
  const a = Math.floor(x),
    b = Math.floor(z),
    f = (t: number) => t * t * (3 - 2 * t),
    u = f(x - a),
    v = f(z - b),
    p = hash(a, b, s) * (1 - u) + hash(a + 1, b, s) * u,
    q = hash(a, b + 1, s) * (1 - u) + hash(a + 1, b + 1, s) * u;
  return p * (1 - v) + q * v;
}
/** Куда смотрит вход наружу и вдоль стороны. */
export const OUT = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const;

export class Land {
  readonly n: number;
  readonly lo = -PAD;
  readonly hi: number;
  private w: number;
  private H: Int8Array;
  /** Расстояние до середины ближайшей тропы, по мелкой сетке. */
  private T: Float32Array;
  constructor(readonly level: Level) {
    const n = (this.n = level.size);
    this.hi = n + PAD;
    this.w = n + PAD * 2;
    this.H = new Int8Array(this.w * this.w);
    for (let z = this.lo; z < this.hi; z++) for (let x = this.lo; x < this.hi; x++) this.H[this.i(x, z)] = this.shape(x, z);
    this.T = new Float32Array((this.w * SUB) ** 2).fill(9);
    for (const g of level.gates) this.trail(g);
  }
  private i = (x: number, z: number) => (z + PAD) * this.w + x + PAD;
  inside = (x: number, z: number) => x >= 0 && z >= 0 && x < this.n && z < this.n;
  /** Сколько клеток до карты: сзади и спереди. */
  back = (x: number, z: number) => Math.max(0, -x, -z);
  front = (x: number, z: number) => Math.max(0, x - this.n, z - this.n);
  /** Ступень клетки; за пределами построенного — как у ближайшей. */
  h = (x: number, z: number) => this.H[this.i(clamp(x, this.lo, this.hi - 1), clamp(z, this.lo, this.hi - 1))];
  layer = (l: 'ground' | 'build' | 'decor', x: number, z: number) => (this.inside(x, z) ? this.level.layers[l][z * this.n + x] : 0);
  /** Середина дороги за воротами на расстоянии d от края: слегка извилиста. */
  private bend = (g: Gate, d: number) => Math.sin(d * 0.42 + g.cell.x) * Math.min(1.6, d * 0.16);
  /** Расстояние от точки за краем до дороги ворот (поперёк) и вдоль неё; null — ворота на другой стороне. */
  road(g: Gate, x: number, z: number) {
    const [ox, oz] = OUT[g.side],
      gx = g.cell.x + 0.5,
      gz = g.cell.z + 0.5,
      d = (x - gx) * ox + (z - gz) * oz;
    return d < 0 ? null : { d, t: (ox ? z - gz : x - gx) - this.bend(g, d) };
  }
  private shape(cx: number, cz: number) {
    if (this.inside(cx, cz)) return this.level.layers.height[cz * this.n + cx];
    const x = cx + 0.5,
      z = cz + 0.5,
      j = (noise(x * 0.32, z * 0.32, 5) - 0.5) * 3.4 + (hash(cx, cz, 9) - 0.5) * 0.7,
      b = this.back(x, z),
      f = this.front(x, z);
    for (const g of this.level.gates) {
      const r = this.road(g, x, z);
      if (r && Math.abs(r.t) < (f > 0 ? 1.7 : 2.1) + (hash(cx, cz, 3) - 0.5) * 0.5) return 0;
    }
    const up = b + j > 1.7 ? Math.min(5, 1 + Math.floor((b + j - 1.7) / 2.1)) : 0,
      down = f + j * 0.8 > 1.1 ? Math.min(5, 1 + Math.floor((f + j * 0.8 - 1.1) / 0.8)) : 0;
    return up - down;
  }
  /** Тропа: дешёвый путь по долине от входа к замку, сглаженный. */
  private trail(g: Gate) {
    const { n, level } = this,
      { moveCost, height } = level.layers,
      m = level.castle,
      cost = new Float32Array(n * n).fill(1e9),
      from = new Int32Array(n * n).fill(-1),
      open: number[] = [g.cell.z * n + g.cell.x],
      goal = (k: number) => Math.max(Math.abs((k % n) - m.x), Math.abs(((k / n) | 0) - m.z)) <= 3;
    cost[open[0]] = 0;
    let end = -1;
    // очередь ведёрками: цены малы, карта мала
    const bucket: number[][] = [open];
    for (let c = 0; c < bucket.length && end < 0; c++)
      for (const k of bucket[c] ?? []) {
        if (Math.floor(cost[k]) !== c) continue;
        if (goal(k)) {
          end = k;
          break;
        }
        const x = k % n,
          z = (k / n) | 0;
        for (let dz = -1; dz <= 1; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const a = x + dx,
              b = z + dz,
              q = b * n + a;
            if ((!dx && !dz) || a < 0 || b < 0 || a >= n || b >= n || moveCost[q] === 255 || height[q]) continue;
            if (dx && dz && (moveCost[z * n + a] === 255 || moveCost[b * n + x] === 255)) continue;
            let near = 0;
            for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (height[clamp(b + j, 0, n - 1) * n + clamp(a + i, 0, n - 1)]) near = 3;
            // тропа правил (moveCost 2) главнее, остальное — на случай карты без троп
            const v = cost[k] + (moveCost[q] < 3 ? 1.2 : 6 + near + noise(a * 0.3, b * 0.3, 21) * 5) * (dx && dz ? 1.4 : 1);
            if (v >= cost[q]) continue;
            cost[q] = v;
            from[q] = k;
            (bucket[Math.floor(v)] ??= []).push(q);
          }
      }
    let line: [number, number][] = [];
    for (let k = end; k >= 0; k = from[k]) line.push([(k % n) + 0.5, ((k / n) | 0) + 0.5]);
    const [ox, oz] = OUT[g.side];
    for (let d = 1; d < PAD + 1; d++) {
      const t = this.bend(g, d);
      line.push([g.cell.x + 0.5 + ox * d + (ox ? 0 : t), g.cell.z + 0.5 + oz * d + (oz ? 0 : t)]);
    }
    for (let r = 0; r < 3; r++) line = line.flatMap((p, i) => (i ? [[line[i - 1][0] * 0.75 + p[0] * 0.25, line[i - 1][1] * 0.75 + p[1] * 0.25], [line[i - 1][0] * 0.25 + p[0] * 0.75, line[i - 1][1] * 0.25 + p[1] * 0.75]] : [p])) as [number, number][];
    const W = this.w * SUB,
      R = 6;
    for (const [x, z] of line) {
      const a = Math.floor((x + PAD) * SUB),
        b = Math.floor((z + PAD) * SUB);
      for (let j = Math.max(0, b - R); j <= Math.min(W - 1, b + R); j++)
        for (let i = Math.max(0, a - R); i <= Math.min(W - 1, a + R); i++) {
          const d = Math.hypot((i + 0.5) / SUB - PAD - x, (j + 0.5) / SUB - PAD - z);
          if (d < this.T[j * W + i]) this.T[j * W + i] = d;
        }
    }
  }
  /** Расстояние до тропы (9 — далеко). */
  toTrail(x: number, z: number) {
    const W = this.w * SUB,
      a = Math.floor((x + PAD) * SUB),
      b = Math.floor((z + PAD) * SUB);
    return a < 0 || b < 0 || a >= W || b >= W ? 9 : this.T[b * W + a];
  }
  /** Рисунок ровной земли в точке: 1 мостовая, 4 тропа, 0 трава. Края рваные. */
  kind(x: number, z: number) {
    const cx = Math.floor(x),
      cz = Math.floor(z),
      r = noise(x * 1.7, z * 1.7, 31);
    if (this.layer('ground', cx, cz)) {
      // крайние камни мостовой местами выпали
      const e = 0.3 * r + 0.08 * hash(x, z, 4),
        fx = x - cx,
        fz = z - cz,
        off = (dx: number, dz: number) => !this.layer('ground', cx + dx, cz + dz);
      if (r < 0.45 || !((fx < e && off(-1, 0)) || (1 - fx < e && off(1, 0)) || (fz < e && off(0, -1)) || (1 - fz < e && off(0, 1)))) return 1;
    }
    // петляет, хотя путь правил прямой
    const w = (s: number) => (noise(x * 0.33, z * 0.33, s) - 0.5) * 1.7;
    return this.toTrail(x + w(33), z + w(34)) < 0.38 + 0.42 * r ? 4 : 0;
  }
}
