// Лучи маны: главный прибор игры. Читают состояние правил, а не события, поэтому верны и после загрузки, и на паузе.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Crystal, type State, type Tower } from '../sim/schema';
import { MAX_CRYSTALS } from '../core/layout';
import { clamp, damp, ease, lerp } from '../core/anim';
import { DRY, MANA, MANA_DIM, MANA_HOT, TINT } from './colors';
import { BEAM, DASH, DOTS, type Ribbons } from './ribbons';
import { HALO, SPARKLE, STAR, type Sprites } from './sprites';

/** Толщина в игровых пикселях: слабый поток, полный, предел. */
const THIN = 1,
  THICK = 5;
/** Ниже этой доли потока луч — нить. */
const IDLE = 0.05;
interface Ray {
  tower: number | null;
  /** Конец луча сейчас и там, откуда он поворачивает. */
  end: THREE.Vector3;
  from: THREE.Vector3;
  /** Полное время поворота. */
  turn: number;
  /** 0..1 — выпущен ли луч. */
  out: number;
  flow: number;
  phase: number;
  arrived: boolean;
  drip: number;
}
export class Beams {
  private rays: Ray[] = Array.from({ length: MAX_CRYSTALS }, () => ({
    tower: null, end: new THREE.Vector3(), from: new THREE.Vector3(), turn: 0.6, out: 0, flow: 0, phase: 0, arrived: false, drip: 0,
  }));
  private tip = new THREE.Vector3();
  private ghostA = new THREE.Vector3();
  private ghostB = new THREE.Vector3();
  private ghost = false;
  /** Сколько лучей погашено при падении замка. */
  dark = 0;
  constructor(
    private ctx: Ctx,
    private lines: Ribbons,
    private sp: Sprites,
  ) {}
  reset() {
    this.dark = 0;
    this.ghost = false;
    for (const r of this.rays) {
      r.tower = null;
      r.out = r.flow = 0;
      r.arrived = false;
    }
    // продолжение партии: лучи уже светят, разворачивать их заново не нужно
    for (const c of this.ctx.sim.state.crystals) {
      const r = this.rays[c.id];
      if (!r || c.tower === null || c.turning > 0) continue;
      r.tower = c.tower;
      r.out = 1;
      r.arrived = true;
      r.flow = c.flow / this.ctx.sim.beam;
    }
  }
  show(from: THREE.Vector3 | null, to?: THREE.Vector3) {
    this.ghost = !!(from && to);
    if (from && to) {
      this.ghostA.copy(from);
      this.ghostB.copy(to);
    }
  }
  update(dt: number, time: number, game: number, s: State) {
    // бег искр виден и на паузе, но медленный: направление — это сведения, а не бой
    const run = game > 0 ? game : dt * 0.3;
    for (const c of s.crystals) if (c.id >= this.dark) this.ray(c, dt, time, run, s);
    for (const t of s.towers) this.crown(t);
    if (this.ghost) {
      this.lines.hold(this.ghostA, this.ghostB, MANA_HOT, 2, DASH, 0, time * 26);
      this.sp.brush(HALO, MANA_HOT, 1, 26 + Math.sin(time * 6) * 2, 0, 0, 0, true);
      this.sp.hold(this.ghostB.x, this.ghostB.y - 0.15, this.ghostB.z, 0.7);
    }
  }
  private ray(c: Crystal, dt: number, time: number, run: number, s: State) {
    const r = this.rays[c.id],
      a = this.ctx.entities.crystal(c.id);
    if (!r || !a) return;
    if (c.tower !== r.tower) {
      if (c.tower !== null) {
        // поворот от нынешнего конца; спрятанный луч растёт из самого кристалла
        if (r.out < 0.1) r.end.copy(a);
        r.from.copy(r.end);
        r.turn = Math.max(c.turning, 0.05);
      }
      r.tower = c.tower;
      r.arrived = false;
    }
    let t: Tower | null = null;
    for (const q of s.towers) if (q.id === c.tower) t = q;
    const b = t && this.ctx.entities.muzzle(t.id);
    if (!t || !b) {
      r.flow = 0;
      r.out = Math.max(0, r.out - dt * 5);
      if (r.out > 0) {
        this.tip.lerpVectors(a, r.end, r.out);
        this.lines.hold(a, this.tip, MANA_DIM, 1, BEAM, 0.2, r.phase);
      }
      return;
    }
    r.out = Math.min(1, r.out + dt * 8);
    const left = Math.max(0, c.turning - this.ctx.alpha * STEP);
    if (left > 0) {
      this.swing(r, a, b, ease.io(clamp(1 - left / r.turn, 0, 1)));
      r.flow = damp(r.flow, 0.12, 9, dt);
      r.phase += run * 40;
      // куда приказано: нить видна сразу, даже если правила стоят
      this.lines.hold(a, b, MANA, 1, DASH, 0, time * 22);
      this.lines.hold(a, r.end, MANA, 2, BEAM, 0.35, r.phase);
      if ((r.drip += run * 30) > 1) {
        r.drip = 0;
        this.sp.brush(SPARKLE, MANA, 0.35, 2, 1, 3, 1, true);
        this.sp.put(r.end.x, r.end.y, r.end.z, Math.sin(time * 50) * 0.6, 0.4, Math.cos(time * 37) * 0.6);
      }
      return;
    }
    r.end.copy(b);
    if (!r.arrived) {
      r.arrived = true;
      this.hit(b);
    }
    r.flow = damp(r.flow, clamp(c.flow / this.ctx.sim.beam, 0, 1.2), 9, dt);
    if (r.flow < IDLE) {
      // полная башня — тихая нить; пустая без потока — редкие тусклые обрывки
      const full = t.mana > t.maxMana * 0.9;
      this.lines.hold(a, b, full ? MANA_DIM : DRY, 1, DOTS, 0, time * (full ? 2 : 5), full ? 6 : 13);
      return;
    }
    const boost = clamp(t.boost, 0, 1);
    r.phase += run * (26 + 44 * r.flow + 26 * boost);
    this.lines.hold(a, b, MANA, lerp(THIN, THICK, Math.min(1, r.flow)), BEAM, Math.min(1, r.flow), r.phase, boost);
    if ((r.drip += run * r.flow * (7 + boost * 6)) > 1) {
      r.drip = 0;
      const k = r.phase * 1.7;
      this.sp.brush(SPARKLE, MANA_HOT, 0.4, 2, 1, -1, 2, true);
      this.sp.put(b.x, b.y, b.z, Math.sin(k) * 1.1, 0.5, Math.cos(k) * 1.1);
    }
  }
  /** Конец луча идёт дугой вокруг кристалла, а не сквозь замок. */
  private swing(r: Ray, a: THREE.Vector3, b: THREE.Vector3, k: number) {
    const x0 = r.from.x - a.x,
      z0 = r.from.z - a.z,
      x1 = b.x - a.x,
      z1 = b.z - a.z,
      r0 = Math.hypot(x0, z0),
      a1 = Math.atan2(x1, z1),
      a0 = r0 < 0.3 ? a1 : Math.atan2(x0, z0);
    let d = a1 - a0;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    const q = a0 + d * k,
      R = lerp(r0, Math.hypot(x1, z1), k);
    r.end.set(a.x + Math.sin(q) * R, lerp(r.from.y, b.y, k), a.z + Math.cos(q) * R);
  }
  private hit(b: THREE.Vector3) {
    this.sp.brush(STAR, MANA_HOT, 0.16, 15, 5, 0, 0, true);
    this.sp.put(b.x, b.y, b.z, 0, 0, 0);
    this.sp.brush(SPARKLE, MANA, 0.45, 2, 1, 4, 2, true);
    for (let i = 0; i < 8; i++) this.sp.put(b.x, b.y, b.z, Math.sin(i * 0.785) * 2.2, 1.2, Math.cos(i * 0.785) * 2.2);
  }
  /** Два луча: вокруг вершины вращается двойной венец. */
  private crown(t: Tower) {
    if (t.boost < 0.05) return;
    const m = this.ctx.entities.muzzle(t.id);
    if (!m) return;
    const k = Math.min(1, t.boost);
    this.sp.brush(HALO, MANA_HOT, 1, 38 + 14 * k, 0, 0, 0, true);
    this.sp.hold(m.x, m.y - 0.1, m.z, 0.35 + 0.35 * k);
    this.sp.brush(HALO, TINT[t.kind], 1, 22 + 10 * k, 0, 0, 0, true);
    this.sp.hold(m.x, m.y + 0.35, m.z, 0.3 + 0.4 * k);
  }
  /** Луч гаснет при падении замка: место кристалла для искр. */
  snuff(i: number) {
    this.dark = Math.max(this.dark, i + 1);
    return this.ctx.entities.crystal(i);
  }
}
