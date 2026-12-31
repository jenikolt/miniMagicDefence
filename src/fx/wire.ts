// Отрезок луча: толщина ступенями, бег искр сквозь изломы, соседние лучи не ложатся друг на друга.
import * as THREE from 'three';
import { PPU, RIGHT, UP } from '../core/layout';
import { clamp, lerp } from '../core/anim';
import type { RGB } from './colors';
import { BEAM, DOTS, type Ribbons } from './ribbons';
/** Толщина в игровых пикселях: слабый поток, полный луч кристалла, предел: луч в саму призму тянет вдвое больше маны. */
const THIN = 1,
  THICK = 5,
  FAT = 8;
/** Ниже этой доли потока луч — нить. */
export const IDLE = 0.05;
/** Между лучами, у которых общий отрезок, пикселей; вся связка не шире WIDE. */
const LANE = 7,
  WIDE = 21;
export const thick = (flow: number) => Math.floor(clamp(lerp(THIN, THICK, flow), THIN, FAT) + 0.5);
const A = new THREE.Vector3(),
  B = new THREE.Vector3();
/** Лучей, среди которых ищем соседей; «рядом» — почти параллельны и ближе стольких пикселей. */
const LOOK = 80,
  SIDE = 44,
  /** Хвостик нити у башни и у кристалла, пикселей. */
  STUB = 26;
export class Wire {
  /** Игрок распоряжается: луч или призма в руке, затишье. Тогда нити полных башен видны целиком. */
  plan = true;
  /** В руке луч, призма или призрак: ставит ghost.ts. */
  aiming = false;
  /** Лучи прошлого и этого кадра: середина, направление, длина на экране. */
  private was = new Float32Array(LOOK * 5);
  private now = new Float32Array(LOOK * 5);
  private wasN = 0;
  private nowN = 0;
  begin() {
    [this.was, this.now] = [this.now, this.was];
    this.wasN = this.nowN;
    this.nowN = 0;
  }
  /** Сколько лучей идут рядом туда же, 0..3: такая связка светит вполсилы, иначе это забор. */
  private many(a: THREE.Vector3, b: THREE.Vector3) {
    const u0 = (a.x * RIGHT[0] + a.z * RIGHT[2]) * PPU,
      v0 = (a.x * UP[0] + a.y * UP[1] + a.z * UP[2]) * PPU,
      u1 = (b.x * RIGHT[0] + b.z * RIGHT[2]) * PPU,
      v1 = (b.x * UP[0] + b.y * UP[1] + b.z * UP[2]) * PPU,
      l = Math.hypot(u1 - u0, v1 - v0) || 1,
      x = (u1 - u0) / l,
      y = (v1 - v0) / l,
      u = (u0 + u1) / 2,
      v = (v0 + v1) / 2,
      { was, now } = this;
    if (this.nowN < LOOK) {
      const o = this.nowN++ * 5;
      now[o] = u;
      now[o + 1] = v;
      now[o + 2] = x;
      now[o + 3] = y;
      now[o + 4] = l;
    }
    let n = -1; // себя тоже найдём
    for (let i = 0; i < this.wasN; i++) {
      const o = i * 5;
      if (Math.abs(x * was[o + 3] - y * was[o + 2]) > 0.2) continue;
      const du = was[o] - u,
        dv = was[o + 1] - v;
      if (Math.abs(du * y - dv * x) < SIDE && Math.abs(du * x + dv * y) < (l + was[o + 4]) * 0.4) n++;
    }
    return clamp(n, 0, 3);
  }
  /** Нить полной башни: в бою — только хвостики у концов. */
  thread(a: THREE.Vector3, b: THREE.Vector3, c: RGB, shift: number, step: number, lane = 0, of = 1) {
    this.line(a, b, c, 1, DOTS, this.plan ? 0 : STUB, shift, step, lane, of);
  }
  /** Прилив 0..1: по лучам бегут вздутия. */
  swell = 0;
  constructor(private lines: Ribbons) {}
  /** Длина отрезка на экране, игровые пиксели. */
  px(a: THREE.Vector3, b: THREE.Vector3) {
    const x = b.x - a.x,
      y = b.y - a.y,
      z = b.z - a.z;
    return Math.hypot(x * RIGHT[0] + z * RIGHT[2], x * UP[0] + y * UP[1] + z * UP[2]) * PPU;
  }
  /** lane — номер в связке из of лучей: отрезок сдвигается поперёк себя. */
  line(a: THREE.Vector3, b: THREE.Vector3, c: RGB, w: number, kind: number, p0: number, p1: number, p2 = 0, lane = 0, of = 1) {
    if (of < 2) return this.lines.hold(a, b, c, w, kind, p0, p1, p2);
    const x = b.x - a.x,
      z = b.z - a.z,
      du = x * RIGHT[0] + z * RIGHT[2],
      dv = x * UP[0] + (b.y - a.y) * UP[1] + z * UP[2],
      l = Math.hypot(du, dv) || 1,
      k = ((lane - (of - 1) / 2) * Math.min(LANE, WIDE / (of - 1))) / PPU,
      u = (-dv / l) * k,
      v = (du / l) * k;
    A.set(a.x + RIGHT[0] * u + UP[0] * v, a.y + UP[1] * v, a.z + RIGHT[2] * u + UP[2] * v);
    B.set(b.x + A.x - a.x, b.y + A.y - a.y, b.z + A.z - a.z);
    this.lines.hold(A, B, c, w, kind, p0, p1, p2);
  }
  beam(a: THREE.Vector3, b: THREE.Vector3, c: RGB, w: number, flow: number, phase: number, boost: number, lane: number, of: number, cut = 0) {
    // cut: 1 — начало не конец луча, 2 — конец не конец (отрезок рассечён пожирателем)
    this.line(a, b, c, w, BEAM, Math.min(1, flow), phase, Math.min(0.99, boost) + Math.round(this.swell * 8) + 16 * this.many(a, b) + 64 * cut, lane, of);
  }
  /** Порванный отрезок догорает сам; at — конец, у которого порвалось: 0 начало, 1 конец. */
  tear(a: THREE.Vector3, b: THREE.Vector3, c: RGB, w: number, at: number, seed: number) {
    this.lines.torn(a, b, c, w, at, seed);
  }
}
