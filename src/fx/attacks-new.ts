// Удары башен третьей итерации. Луч рисуется каждый кадр по State, Вихрь и Глубина — по событию shot.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Enemy, SimEvent, State } from '../sim/schema';
import { PPU, at, groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { CLAY, CLAY_DARK, DEEP_HOT, DUST, EMBER, GALE, LIGHT_OF, RAY, RAY_HOT, SMOKE, type RGB } from './colors';
import { WATER, type Decals } from './decals';
import type { Clocks, Later } from './pool';
import { RayPaths } from './paths-wind';
import { FOCUS, type Ribbons } from './ribbons';
import { CLOD, GUST, SMOKE as PUFF, SPARKLE, STAR, STONE, SWIRL, type Sprites } from './sprites';
import { DULL, WAVE, steps } from './spots-magic';
type Shot = Extract<SimEvent, { e: 'shot' }>;
type P = { x: number; y: number; z: number };
/** Линза Луча вынесена к цели; порыв летит столько секунд; вал земли идёт столько. */
const LENS = 0.36,
  BLOW = 0.15,
  ROLL = 0.8,
  /** Камень Глубины: серо-охристый, темнее дорог. */
  ROCKY: RGB = [0.36, 0.29, 0.21];
export class NewAttacks {
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private drip = 0;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
  ) {
    this.rays = new RayPaths(ctx, sp, lines, clock, rnd);
  }
  private rays: RayPaths;
  reset() {
    this.rays.reset();
  }
  /** Живой враг по номеру. */
  private foe(s: State, id: number): Enemy | null {
    for (const e of s.enemies) if (e.id === id) return e.hp > 0 ? e : null;
    return null;
  }
  /** Светильник раз в удар и слабый: башен может быть много. */
  ray(e: Shot) {
    if (e.path === 'a') this.rays.hit(e);
    const f = this.ctx.entities.enemy(e.hits[0]);
    let heat = 0;
    for (const t of this.ctx.sim.state.towers) if (t.id === e.tower) heat = t.heat;
    if (f && heat > 0.3) this.later.add(this.clock.game, f.x, f.y + 0.6, f.z, LIGHT_OF.ray, 0.3 + 0.7 * heat, 0.3, 0);
  }
  /** Порыв: серпы со струями летят от башни, у цели расходятся короткой россыпью дальше по ветру; над головами — виток. */
  gale(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      r = Math.max(0.6, e.r),
      l = Math.hypot(x - m.x, z - m.z) || 1,
      ux = (x - m.x) / l,
      uz = (z - m.z) / l,
      sx = m.x + ux * 0.55,
      sz = m.z + uz * 0.55,
      f = e.hits.length ? this.ctx.entities.enemy(e.hits[0]) : null,
      top = f ? f.y + f.h * 0.5 : y + 0.6;
    sp.floor = -9;
    sp.brush(GUST, GALE, BLOW, 19, 23);
    for (let i = 0; i < (lush > 0.5 ? 2 : 1); i++) sp.put(sx, m.y - 0.1, sz, (x - sx) / BLOW, (top - m.y + 0.1) / BLOW, (z - sz) / BLOW, i * 0.07);
    // россыпь: средний серп поверх толпы, боковые под фигурами
    const wide = Math.min(33, r * PPU * 0.7);
    for (let i = -1; i < 2; i++) {
      if (lush < (i ? 0.45 : 0.22)) continue;
      const a = i * 0.75,
        vx = ux * Math.cos(a) + uz * Math.sin(a),
        vz = uz * Math.cos(a) - ux * Math.sin(a),
        v = r * (i ? 5 : 4.2);
      sp.brush(GUST, GALE, 0.27, wide * 0.8, wide, 0, 4, false, i !== 0 || lush < 0.45);
      sp.put(x - vx * r * 0.3, i ? y + 0.3 : top + 0.2, z - vz * r * 0.3, vx * v, 0, vz * v, BLOW);
    }
    // виток над головами: по нему Вихрь узнают в гуще
    if (lush > 0.3) {
      const w = Math.min(45, r * PPU);
      sp.brush(SWIRL, GALE, 0.28, w * 0.8, w, 0, 1, false, false);
      sp.put(x, y + 0.2 + Math.max(1.3, top - y + 0.5), z, ux * 1.6, 0.4, uz * 1.6, BLOW);
    }
    sp.floor = y;
    sp.brush(PUFF, DUST, 0.6, 5, 11, -0.4, 2.5);
    for (let i = Math.ceil(7 * this.rich * lush); i > 0; i--) {
      const a = Math.atan2(ux, uz) + (rnd() - 0.5) * 2,
        v = 3 + rnd() * 3;
      sp.put(x, y + 0.15, z, Math.sin(a) * v, 0.5, Math.cos(a) * v, BLOW, 0, 0.7 + rnd() * 0.5);
    }
    this.later.add(this.clock.game + BLOW, x, y + 0.9, z, LIGHT_OF.gale, 0.7 * power * lush, 0.35, 0);
  }
  /** Удар молота: свет из жерла, вал земли до края дальности, комья подпрыгивают, когда он проходит. */
  depth(e: Shot, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { level, state } = this.ctx.sim,
      { x, z } = e.at,
      r = e.r,
      /** Когда вал доходит до доли радиуса q: обратная к рисунку WAVE. */
      when = (q: number) => ((1 - Math.pow(1 - Math.min(1, q), 1 / 1.7)) / 1.12) * ROLL;
    sp.floor = y;
    sp.brush(SPARKLE, DEEP_HOT, 0.5, 3, 1, 9, 1);
    for (let i = Math.ceil(8 * this.rich); i > 0; i--) sp.put(x, y + 0.6, z, (rnd() - 0.5) * 1.6, 3 + rnd() * 2, (rnd() - 0.5) * 1.6);
    sp.brush(PUFF, DUST, 0.7, 7, 14, -0.6, 2.5);
    for (let i = Math.ceil(5 * this.rich); i > 0; i--) {
      const a = rnd() * 6.28;
      sp.put(x + Math.sin(a) * 0.4, y + 0.3, z + Math.cos(a) * 0.4, Math.sin(a) * 2, 0.6, Math.cos(a) * 2);
    }
    steps(level, x, z, r, h => this.spots.put(WAVE, x, h, z, r, r, DEEP_HOT, ROLL, 0, false, lush > 0.7 ? 0 : lush > 0.4 ? 1 : 2));
    // камни подскакивают на гребне, за ними пыль
    clods(this.ctx, sp, rnd, x, z, r, Math.ceil(44 * this.rich * lush), when, 1.3, ROCKY, CLAY, STONE, 9);
    sp.brush(PUFF, DUST, 0.5, 5, 10, -0.5, 2);
    for (let i = Math.ceil(16 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        q = 0.3 + 0.7 * rnd(),
        px = x + Math.sin(a) * q * r,
        pz = z + Math.cos(a) * q * r;
      if (at(level, level.layers.ground, px, pz) === WATER) continue;
      sp.floor = groundY(level, px, pz);
      sp.put(px, sp.floor + 0.1, pz, Math.sin(a) * 0.8, 0.6, Math.cos(a) * 0.8, when(q));
    }
    this.later.add(this.clock.game, x, y + 0.9, z, LIGHT_OF.depth, 0.9 * power * lush, 0.35, 0);
    // под врагами земля выбивает камни — поверх толпы, не больше пяти целей: Глубину видно и там, где вал закрыт
    for (let i = 0, n = Math.min(e.hits.length, Math.ceil(5 * lush)); i < n; i++) {
      const f = this.foe(state, e.hits[Math.floor((i * e.hits.length) / n)]);
      if (!f || f.layer === 'under') continue;
      const q = when(Math.hypot(f.x - x, f.z - z) / r);
      sp.floor = groundY(level, f.x, f.z);
      for (let j = -1; j < 2; j++) {
        sp.brush(STONE, j ? ROCKY : CLAY, 0.55, j ? 8 : 10, j ? 7 : 9, 13, 0, false, false);
        sp.put(f.x + 0.3 + j * 0.2, sp.floor + 0.2, f.z + 0.3 - j * 0.2, j * 0.9, 3.6 - Math.abs(j) * 0.6, -j * 0.9, q);
      }
    }
    this.buried(e, r, when);
  }
  /** Под землёй: глухая вспышка сквозь трещины там, где достало. */
  buried(e: Shot, r: number, when: (q: number) => number) {
    const { sp, rnd } = this,
      { level, state } = this.ctx.sim,
      { x, z } = e.at;
    let left = 5;
    for (const id of e.hits) {
      const f = this.foe(state, id);
      if (!f || f.layer !== 'under' || left-- <= 0) continue;
      const g = groundY(level, f.x, f.z),
        t = when(Math.hypot(f.x - x, f.z - z) / r);
      this.spots.put(DULL, f.x, g, f.z, 0.85, 0.85, DEEP_HOT, 0.7, t);
      sp.floor = g;
      sp.brush(CLOD, CLAY, 0.6, 5, 4, 10);
      for (let i = Math.ceil(5 * this.rich); i > 0; i--) sp.put(f.x + (rnd() - 0.5) * 0.5, g + 0.1, f.z + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 1.4, 2.2 + rnd(), (rnd() - 0.5) * 1.4, t);
    }
  }
  /** Лучи башен: пока жжёт — линия стоит. На паузе и после загрузки тоже. */
  update(game: number, s: State) {
    if (s.phase === 'over') return;
    const { sp, rnd, a, b } = this;
    this.drip += game;
    const spit = this.drip > 0.05;
    if (spit) this.drip = 0;
    for (const t of s.towers) {
      if (t.kind !== 'ray' || t.target === null || t.hungry) continue;
      const e = this.foe(s, t.target),
        f = e && this.ctx.entities.enemy(e.id),
        m = this.ctx.entities.muzzle(t.id);
      if (!f || !m || (!this.ctx.stage.sees(f.x, f.z, 2) && !this.ctx.stage.sees(m.x, m.z, 2))) continue;
      if (t.path) {
        if (t.path === 'a') this.rays.fan(t, m, LENS, spit);
        else this.rays.needle(t, m, f, LENS, spit);
        continue;
      }
      b.set(f.x, f.y + f.h * 0.55, f.z);
      const l = Math.hypot(b.x - m.x, b.z - m.z) || 1,
        h = clamp(t.heat, 0, 1);
      a.set(m.x + ((b.x - m.x) / l) * LENS, m.y, m.z + ((b.z - m.z) / l) * LENS);
      this.lines.hold(a, b, RAY, 11 + 2 * h, FOCUS, h, this.clock.game);
      // место ожога: звезда растёт с накалом
      const size = 7 + Math.round(8 * h) + (Math.floor(this.clock.game * 14) % 2) * 2;
      sp.floor = -9;
      sp.brush(STAR, h > 0.6 ? RAY_HOT : RAY, 1, size, size);
      sp.hold(b.x, b.y, b.z, 0);
      if (!spit || rnd() > 0.35 + 0.65 * h) continue;
      const back = 1 + rnd() * 1.5;
      sp.floor = f.y;
      sp.brush(SPARKLE, h > 0.5 ? RAY_HOT : EMBER, 0.4, 2, 1, 7, 1);
      sp.put(b.x, b.y, b.z, ((a.x - b.x) / l) * back + (rnd() - 0.5) * 2, 1 + rnd() * 1.6, ((a.z - b.z) / l) * back + (rnd() - 0.5) * 2);
      if (h > 0.75 && rnd() < 0.3) {
        sp.brush(PUFF, SMOKE, 0.7, 4, 9, -1.2, 1);
        sp.put(b.x, b.y + 0.2, b.z, 0.2, 0.7, -0.2);
      }
    }
  }
}
/** Комья подскакивают в круге в тот миг, когда до них доходит волна: when(доля радиуса) — секунд до неё. */
export function clods(ctx: Ctx, sp: Sprites, rnd: () => number, x: number, z: number, r: number, n: number, when: (q: number) => number, jump: number, c0: RGB = CLAY, c1: RGB = CLAY_DARK, kind = CLOD, size = 5) {
  const a0 = rnd() * 6.28,
    up = Math.sqrt(jump);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * 2.4,
      q = Math.sqrt((i + 0.7) / n) * 0.97,
      px = x + Math.sin(a) * q * r,
      pz = z + Math.cos(a) * q * r;
    if (!ctx.stage.sees(px, pz, 0.5) || (kind === STONE && at(ctx.sim.level, ctx.sim.level.layers.ground, px, pz) === WATER)) continue;
    sp.floor = groundY(ctx.sim.level, px, pz);
    sp.brush(kind, i % 3 ? c0 : c1, 0.42 * up, size - (i % 3), size - 2, 13);
    sp.put(px, sp.floor + 0.02, pz, Math.sin(a) * 0.4, 2.6 * up, Math.cos(a) * 0.4, when(q));
  }
}
