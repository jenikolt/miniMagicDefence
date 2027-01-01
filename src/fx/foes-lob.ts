// Осадный: камень по дуге, тень под ним, скобки на месте удара — всё по State.lobs. Удар — когда снаряд пропал из State.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Lob, type SimEvent, type State } from '../sim/schema';
import { groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { DUST, STONE, STONE_DARK, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { NEEDLE, type Ribbons } from './ribbons';
import type { Cover } from './foes-cover';
import { ROCK, SHADE, TARGET } from './spots-foes';
import { CRUMB, SHARD, SMOKE as PUFF, type Sprites } from './sprites';
/** Копий в воздухе на кадр. */
export const SPEARS = 40;
const MANY = 32,
  /** Высота дуги над прямой; ложка машины: вверх и вперёд (docs/MODELS.md). */
  ARC = 3.2,
  ARM = 1.4,
  OUT = 0.5,
  BAD: RGB = [1.6, 0.34, 0.2],
  BLAST: RGB = [0.85, 0.2, 0.12],
  ROCKY: RGB = [0.52, 0.48, 0.44],
  TRAIL: RGB = [0.24, 0.215, 0.2],
  WOOD: RGB = [0.3, 0.16, 0.09],
  SHAFT: RGB = [1.1, 0.78, 0.45],
  A = new THREE.Vector3(),
  B = new THREE.Vector3();
export class Lobs {
  /** Летящие по прошлому кадру: номер, место удара; blocked — приняли на купол. */
  private ids = new Int32Array(MANY);
  private x = new Float32Array(MANY);
  private y = new Float32Array(MANY);
  private z = new Float32Array(MANY);
  private blocked = new Uint8Array(MANY);
  private seen = new Uint8Array(MANY);
  /** Осадный стоит не там, где его числят правила: камень вылетает из его ложки. */
  private dx = new Float32Array(MANY);
  private dz = new Float32Array(MANY);
  private n = 0;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private cover: Cover,
    private rnd: () => number,
    private rich: number,
  ) {}
  reset() {
    this.n = 0;
  }
  block(e: Extract<SimEvent, { e: 'blocked' }>) {
    for (let i = 0; i < this.n; i++) if (Math.hypot(this.x[i] - e.x, this.z[i] - e.z) < 0.1) this.blocked[i] = 1;
  }
  update(game: number, s: State) {
    const { ctx, spots, sp, rnd } = this,
      { level } = ctx.sim;
    this.seen.fill(0);
    for (const l of s.lobs) {
      if (l.thrown === 'infantry') {
        this.spear(l);
        continue;
      }
      const castle = l.prey === 'castle',
        k = clamp(1 - (l.left - ctx.alpha * STEP) / l.time, 0, 1),
        y0 = groundY(level, l.x0, l.z0) + ARM,
        g = groundY(level, l.x, l.z),
        y1 = castle ? this.wall(g) : g + 0.8,
        far = OUT / (Math.hypot(l.x - l.x0, l.z - l.z0) || 1),
        q = far + (1 - far) * k,
        y = y0 + (y1 - y0) * k + ARC * 4 * k * (1 - k);
      let i = 0,
        x = l.x0 + (l.x - l.x0) * q,
        z = l.z0 + (l.z - l.z0) * q;
      while (i < this.n && this.ids[i] !== l.id) i++;
      if (i === this.n && this.n < MANY) {
        this.n++;
        this.ids[i] = l.id;
        this.x[i] = l.x;
        this.y[i] = y1;
        this.z[i] = l.z;
        this.blocked[i] = 0;
        const f = ctx.entities.enemy(l.enemy),
          near = f && Math.hypot(f.x - l.x0, f.z - l.z0) < 2;
        this.dx[i] = near ? f.x - l.x0 : 0;
        this.dz[i] = near ? f.z - l.z0 : 0;
      }
      if (i < this.n) {
        this.seen[i] = 1;
        x += this.dx[i] * (1 - k);
        z += this.dz[i] * (1 - k);
      }
      if (!ctx.stage.sees(x, z, 4) && !ctx.stage.sees(l.x, l.z, 1)) continue;
      // одна метка на цель: у ближнего снаряда
      let first = true;
      for (const q of s.lobs) if (q !== l && q.prey === l.prey && (q.left < l.left || (q.left === l.left && q.id < l.id)) && Math.hypot(q.x - l.x, q.z - l.z) < 0.6) first = false;
      if (first) spots.hold(TARGET, l.x, g, l.z, castle ? 0.9 : 1.05, k, BAD, 0, this.cover.hides(l.x, g + (castle ? 1.7 : 1.9), l.z));
      const gy = groundY(level, x, z);
      spots.hold(SHADE, x, gy, z, 0.36, 1 - clamp((y - gy) / 6, 0, 0.8), BAD);
      spots.hold(ROCK, x, y, z, 14, 14, ROCKY, k * 9 + l.id);
      if (rnd() < game * 26 * this.rich) {
        sp.floor = -9;
        sp.brush(PUFF, TRAIL, 0.5, 7, 4, -0.2, 1);
        sp.put(x, y, z, 0, 0.1, 0);
      }
    }
    for (let i = this.n - 1; i >= 0; i--) {
      if (this.seen[i]) continue;
      this.hit(this.x[i], this.y[i], this.z[i], this.blocked[i] > 0);
      const j = --this.n;
      this.ids[i] = this.ids[j];
      this.x[i] = this.x[j];
      this.y[i] = this.y[j];
      this.z[i] = this.z[j];
      this.blocked[i] = this.blocked[j];
      this.seen[i] = this.seen[j];
      this.dx[i] = this.dx[j];
      this.dz[i] = this.dz[j];
    }
  }
  /** Куда бьют замок: у стоящего — в стену, у летящего — в днище. */
  private wall(g: number) {
    return this.ctx.sim.state.roam?.since == null ? g + 1.7 : this.ctx.entities.castle().y + 0.6;
  }
  private spear(l: Lob) {
    const { ctx } = this,
      { level } = ctx.sim,
      k = clamp(1 - (l.left - ctx.alpha * STEP) / l.time, 0, 1),
      f = k < 0.5 ? ctx.entities.enemy(l.enemy) : null,
      x0 = f?.x ?? l.x0,
      z0 = f?.z ?? l.z0,
      y0 = groundY(level, l.x0, l.z0) + 0.8,
      y1 = l.prey === 'castle' ? this.wall(groundY(level, l.x, l.z)) : groundY(level, l.x, l.z) + 0.8,
      at = (v: THREE.Vector3, q: number) => v.set(x0 + (l.x - x0) * q, y0 + (y1 - y0) * q + 3.2 * q * (1 - q), z0 + (l.z - z0) * q);
    if (ctx.stage.sees(l.x, l.z, 5)) this.lines.hold(at(A, Math.max(0, k - 0.14)), at(B, Math.min(1, k + 0.03)), SHAFT, 2, NEEDLE, 0.2);
  }
  /** Камень раскололся: о постройку или о купол, тогда выше и без следа на земле. */
  private hit(x: number, y: number, z: number, blocked: boolean) {
    const { ctx, sp } = this;
    if (!ctx.stage.sees(x, z, 1.5)) return;
    const g = groundY(ctx.sim.level, x, z);
    if (blocked) y = g + 2.2;
    sp.floor = g;
    sp.brush(CRUMB, STONE, 0.95, 5, 3, 10);
    this.burst(12, x, y, z, 3, 3.4);
    sp.brush(CRUMB, STONE_DARK, 0.8, 3, 2, 10);
    this.burst(9, x, y, z, 3.6, 2.6);
    sp.brush(SHARD, WOOD, 0.7, 6, 4, 9);
    if (!blocked) this.burst(4, x, y, z, 2, 2.6);
    sp.brush(PUFF, DUST, 0.95, 9, 18, -0.5, 2.2);
    this.burst(blocked ? 4 : 9, x, y - 0.2, z, 2, 0.8);
    if (blocked) return;
    this.spots.put(RING, x, g, z, 0.9, 1.7, BLAST, 0.4);
    ctx.marks.add('crack', x, z, 0.9, 0.45);
    ctx.stage.shake(0.28);
  }
  private burst(n: number, x: number, y: number, z: number, v: number, up: number) {
    const { rnd, sp } = this;
    for (let i = Math.ceil(n * this.rich); i > 0; i--) {
      const a = rnd() * 6.283,
        q = v * (0.3 + 0.7 * rnd());
      sp.put(x, y, z, Math.sin(a) * q, up * (0.2 + rnd()), Math.cos(a) * q, 0, 0, 0.7 + rnd() * 0.5);
    }
  }
}
