// Отрезок луча: толщина ступенями, бег искр сквозь изломы, соседние лучи не ложатся друг на друга.
import * as THREE from 'three';
import { PPU, RIGHT, UP } from '../core/layout';
import { clamp, lerp } from '../core/anim';
import type { RGB } from './colors';
import { BEAM, type Ribbons } from './ribbons';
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
export class Wire {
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
  beam(a: THREE.Vector3, b: THREE.Vector3, c: RGB, w: number, flow: number, phase: number, boost: number, lane: number, of: number) {
    this.line(a, b, c, w, BEAM, Math.min(1, flow), phase, Math.min(0.99, boost) + Math.round(this.swell * 8), lane, of);
  }
  /** Порванный отрезок догорает сам; at — конец, у которого порвалось: 0 начало, 1 конец. */
  tear(a: THREE.Vector3, b: THREE.Vector3, c: RGB, w: number, at: number, seed: number) {
    this.lines.torn(a, b, c, w, at, seed);
  }
}
