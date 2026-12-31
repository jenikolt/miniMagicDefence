// Выстрелы путей Вихря, Глубины и Луча: Смерч и Шквал, Разлом и Гул, Веер и Игла. Первые три башни — paths.ts.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { SimEvent, Tower } from '../sim/schema';
import { PPU, groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { CLAY, DEEP_HOT, DUST, EMBER, GALE, LIGHT_OF, RAY, RAY_HOT, SMOKE, type RGB } from './colors';
import type { Decals } from './decals';
import type { Clocks, Later } from './pool';
import { FAN, NEEDLE, type Ribbons } from './ribbons';
import { GUST, HALO, SMOKE as PUFF, SPARKLE, STAR, STONE, SWIRL, type Sprites } from './sprites';
import { FUNNEL, ORBIT, PLATE } from './sprites-paths';
import { steps } from './spots-magic';
import { HUM, PULL, RIFT, SQUALL } from './spots-paths';
type Shot = Extract<SimEvent, { e: 'shot' }>;
type P = { x: number; y: number; z: number };
const BLOW = 0.15,
  ROCKY: RGB = [0.36, 0.29, 0.21],
  LEAF: RGB = [0.3, 0.42, 0.2];
export class WindPaths {
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
    private buried: (e: Shot, r: number, when: (q: number) => number) => void,
  ) {}
  shot(e: Shot, m: P, y: number, power: number, lush: number) {
    const a = e.path === 'a';
    if (e.kind === 'gale') a ? this.twister(e, m, y, power, lush) : this.squall(e, m, y, power, lush);
    else if (e.kind === 'depth') a ? this.rift(e, y, power, lush) : this.hum(e, m, y, power, lush);
    else return false;
    return true;
  }
  /** Смерч: воронка вырастает над местом удара, сор и пыль по спирали бегут к ней. */
  private twister(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      r = Math.max(0.8, e.r),
      dim = lush < 0.35;
    sp.floor = -9;
    sp.brush(GUST, GALE, BLOW, 13, 9);
    sp.put(m.x, m.y - 0.1, m.z, (x - m.x) / BLOW, (y + 0.8 - m.y) / BLOW, (z - m.z) / BLOW);
    // воронка одна, в рост полутора врагов и больше; над ней виток
    const tall = Math.round(clamp(r * PPU * (dim ? 0.8 : 1.05), 41, 81));
    sp.floor = y;
    sp.brush(FUNNEL, GALE, 0.95, tall, tall);
    sp.put(x, y, z, 0, 0, 0, BLOW);
    if (!dim) {
      sp.brush(SWIRL, GALE, 0.6, tall * 0.8, tall, 0, 0, false, false);
      sp.put(x, y + tall / PPU / 0.87, z, 0, 0.3, 0, BLOW + 0.1);
    }
    if (!dim) steps(this.ctx.sim.level, x, z, r, h => this.spots.put(PULL, x, h, z, r, r, GALE, 0.75, BLOW));
    sp.floor = y;
    for (let i = Math.ceil(20 * this.rich * lush); i > 0; i--) {
      sp.brush(ORBIT, i % 3 ? CLAY : LEAF, 0.75, i % 2 ? 4 : 3, 2, 7 + rnd() * 3, 2.2, false, i % 3 > 0);
      sp.put(x, y + 0.15, z, r * (0.5 + 0.5 * rnd()), rnd() * 6.28, 0.6 + rnd() * 2, BLOW + rnd() * 0.15);
    }
    // серпы внутрь — от тех, кого тянет
    sp.brush(GUST, GALE, 0.24, 13, 9, 0, 0, false, true);
    for (let i = 0, k = Math.min(e.hits.length, Math.ceil(5 * lush)); i < k; i++) {
      const f = this.ctx.entities.enemy(e.hits[Math.floor((i * e.hits.length) / k)]);
      if (f && Math.hypot(f.x - x, f.z - z) > 0.6) sp.put(f.x, f.y + 0.3, f.z, (x - f.x) / 0.3, 0, (z - f.z) / 0.3, BLOW);
    }
    this.later.add(this.clock.game + BLOW, x, y + 1.2, z, LIGHT_OF.gale, 0.7 * power * lush, 0.6, 0);
  }
  /** Шквал: ровный строй серпов уходит от башни стеной и летит дальше цели; за ним по земле бегут дуги. */
  private squall(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { level } = this.ctx.sim,
      l = Math.hypot(e.at.x - m.x, e.at.z - m.z) || 1,
      ux = (e.at.x - m.x) / l,
      uz = (e.at.z - m.z) / l,
      dir = Math.atan2(ux, uz),
      R = l + Math.max(1, e.r) + 0.6,
      T = 0.42,
      v = (R - 0.7) / T;
    steps(level, m.x, m.z, R, h => this.spots.cast(SQUALL, m.x, h, m.z, R, GALE, T * 1.35, 0, dir));
    if (lush > 0.3) this.spots.cast(SQUALL, m.x, y, m.z, R, GALE, T * 1.35, 0, dir, true);
    sp.floor = -9;
    const rows = lush > 0.6 ? 2 : 1,
      half = lush > 0.35 ? 2 : 1;
    for (let j = 0; j < rows; j++)
      for (let i = -half; i <= half; i++) {
        // строй чуть выгнут: середина впереди; поверх толпы только первый ряд
        const w = i * 0.62 + (j ? 0.3 : 0),
          back = Math.abs(w) * 0.22;
        sp.brush(GUST, GALE, T, 17, 23, 0, 0, false, j > 0);
        sp.put(m.x + ux * (0.6 - back) - uz * w, y + 0.55, m.z + uz * (0.6 - back) + ux * w, ux * v - uz * w * 1.1, 0, uz * v + ux * w * 1.1, j * 0.09);
      }
    // пыль встаёт там, где прошёл фронт
    sp.brush(PUFF, DUST, 0.6, 6, 13, -0.5, 3);
    for (let i = Math.ceil(16 * this.rich * lush); i > 0; i--) {
      const k = 0.25 + 0.75 * rnd(),
        w = (rnd() - 0.5) * 2 * (1 + k),
        px = m.x + ux * R * k - uz * w,
        pz = m.z + uz * R * k + ux * w;
      sp.floor = groundY(level, px, pz);
      sp.put(px, sp.floor + 0.12, pz, ux * 4.5, 0.5, uz * 4.5, k * T, 0, 0.7 + rnd() * 0.5);
    }
    this.later.add(this.clock.game + T * 0.5, e.at.x, y + 0.9, e.at.z, LIGHT_OF.gale, 0.8 * power * lush, 0.3, 0);
  }
  /** Разлом: от башни бегут семь трещин, раскрываются, и земля подбрасывает тех, кто над ними. */
  private rift(e: Shot, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { level, state } = this.ctx.sim,
      { x, z } = e.at,
      r = e.r,
      when = (q: number) => 0.05 + 0.2 * Math.min(1, q);
    steps(level, x, z, r, h => this.spots.put(RIFT, x, h, z, r, r, DEEP_HOT, 1.25, 0, false, lush > 0.45 ? 0 : 1));
    this.buried(e, r, when);
    // под сбитыми встают плиты: одна большая и две мелкие, поверх толпы
    let left = Math.ceil(7 * lush);
    for (const id of e.hits) {
      if (left <= 0) break;
      const f = this.ctx.entities.enemy(id);
      let under = true;
      for (const q of state.enemies) if (q.id === id) under = q.layer === 'under';
      if (!f || under) continue;
      left--;
      const d = when(Math.hypot(f.x - x, f.z - z) / r);
      sp.floor = groundY(level, f.x, f.z);
      for (let j = -1; j < 2; j++) {
        sp.brush(PLATE, j ? ROCKY : [0.46, 0.36, 0.24], 0.68, j ? 9 : 15, j ? 7 : 13, 12);
        sp.put(f.x + 0.25 + j * 0.25, sp.floor + 0.1, f.z + 0.25 - j * 0.25, j * 0.8, (j ? 3.6 : 4.3) + rnd() * 0.5, -j * 0.8, d);
      }
      sp.brush(PUFF, DUST, 0.6, 7, 14, -0.6, 2);
      sp.put(f.x, sp.floor + 0.15, f.z, (rnd() - 0.5) * 1.5, 0.8, (rnd() - 0.5) * 1.5, d);
    }
    // жар и камешки из щелей
    for (let i = Math.ceil(22 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        q = 0.2 + 0.7 * rnd(),
        px = x + Math.sin(a) * q * r,
        pz = z + Math.cos(a) * q * r;
      sp.floor = groundY(level, px, pz);
      if (i % 3) sp.brush(STONE, ROCKY, 0.6, 7, 5, 12);
      else sp.brush(SPARKLE, EMBER, 0.7, 2, 1, 2, 1);
      sp.put(px, sp.floor + 0.05, pz, Math.sin(a) * 0.7, 2.4 + rnd() * 1.8, Math.cos(a) * 0.7, when(q) + rnd() * 0.08);
    }
    this.ctx.marks.add('crack', x, z, r * 0.7, 0.35);
    this.later.add(this.clock.game + 0.08, x, y + 0.8, z, LIGHT_OF.depth, 1.1 * power * lush, 0.6, 0);
    if (lush > 0.6) this.ctx.stage.shake(0.12);
  }
  /** Гул: ровные круги по земле один за другим до самого края; земля не ломается, только дрожат камешки. */
  private hum(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { level } = this.ctx.sim,
      { x, z } = e.at,
      r = e.r,
      T = 1.5,
      when = (q: number) => 0.04 + (q / 1.22) * T * 0.75;
    steps(level, x, z, r, h => this.spots.put(HUM, x, h, z, r, r, DEEP_HOT, T, 0, false, 0));
    if (lush > 0.35) this.spots.put(HUM, x, y, z, r, r, DEEP_HOT, T, 0, false, 0, true);
    // жерло гудит: венцы один за другим сходят с верхушки
    sp.floor = -9;
    for (let i = 0; i < 3; i++) {
      sp.brush(HALO, DEEP_HOT, 0.45, 25, 25);
      sp.put(m.x, m.y + 0.1, m.z, 0, 1.1, 0, i * 0.2);
    }
    this.buried(e, r, when);
    for (let i = Math.ceil(26 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        q = 0.15 + 0.85 * Math.sqrt(rnd()),
        px = x + Math.sin(a) * q * r,
        pz = z + Math.cos(a) * q * r;
      sp.floor = groundY(level, px, pz);
      sp.brush(STONE, ROCKY, 0.3, 5, 5, 13);
      // подпрыгивают дважды на одном месте
      sp.put(px, sp.floor, pz, 0, 1.5, 0, when(q));
      sp.put(px, sp.floor, pz, 0, 1.1, 0, when(q) + 0.3);
    }
    this.later.add(this.clock.game, x, y + 1, z, LIGHT_OF.depth, 0.6 * power * lush, 0.9, 0);
  }
}
/** Веер и Игла: пока башня жжёт, линии стоят. Кого бьёт Веер, помнит последний выстрел; сразу после загрузки — только главная цель. */
export class RayPaths {
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private seen = new Map<number, { ids: number[]; n: number; t: number }>();
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private clock: Clocks,
    private rnd: () => number,
  ) {}
  reset() {
    this.seen.clear();
  }
  hit(e: Shot) {
    let q = this.seen.get(e.tower);
    if (!q) this.seen.set(e.tower, (q = { ids: [0, 0, 0], n: 0, t: 0 }));
    q.n = Math.min(3, e.hits.length);
    for (let i = 0; i < q.n; i++) q.ids[i] = e.hits[i];
    q.t = this.clock.game;
  }
  /** Веер: три клина из одной точки, вспыхивают по очереди. */
  fan(t: Tower, m: P, lens: number, spit: boolean) {
    const { a, b, sp, rnd } = this,
      now = this.clock.game,
      h = clamp(t.heat, 0, 1),
      q = this.seen.get(t.id),
      old = !q || now - q.t > 0.5,
      n = old ? 1 : q.n;
    for (let i = 0; i < n; i++) {
      const f = this.ctx.entities.enemy(old ? t.target! : q.ids[i]);
      if (!f) continue;
      b.set(f.x, f.y + f.h * 0.55, f.z);
      const l = Math.hypot(b.x - m.x, b.z - m.z) || 1,
        // очередь бежит по пучкам: по этому ритму Веер отличают от трёх башен
        beat = this.ctx.settings.calm ? 0.5 : Math.max(0, 1 - ((now * 5 + i / 3) % 1) * 1.6);
      a.set(m.x + ((b.x - m.x) / l) * lens, m.y, m.z + ((b.z - m.z) / l) * lens);
      this.lines.hold(a, b, RAY, 11, FAN, h, now, beat);
      sp.floor = -9;
      const size = 5 + Math.round(3 * h + 3 * beat);
      sp.brush(STAR, h > 0.6 ? RAY_HOT : RAY, 1, size, size);
      sp.hold(b.x, b.y, b.z, 0);
      if (!spit || rnd() > 0.3 + 0.3 * h) continue;
      sp.floor = f.y;
      sp.brush(SPARKLE, EMBER, 0.35, 2, 1, 7, 1);
      sp.put(b.x, b.y, b.z, (rnd() - 0.5) * 2.4, 1 + rnd() * 1.4, (rnd() - 0.5) * 2.4);
    }
  }
  /** Игла: линия в один-три пикселя без ореола прошивает цель насквозь; с накалом у раны разгорается крест. */
  needle(t: Tower, m: P, f: P & { h: number }, lens: number, spit: boolean) {
    const { a, b, c, sp, rnd } = this,
      now = this.clock.game,
      h = clamp(t.heat, 0, 1);
    b.set(f.x, f.y + f.h * 0.6, f.z);
    const l = Math.hypot(b.x - m.x, b.z - m.z) || 1,
      ux = (b.x - m.x) / l,
      uz = (b.z - m.z) / l;
    a.set(m.x + ux * lens, m.y, m.z + uz * lens);
    const far = 0.25 + 0.75 * h;
    c.set(b.x + ux * far, b.y + ((b.y - a.y) / l) * far, b.z + uz * far);
    this.lines.hold(a, c, RAY, 4, NEEDLE, h, now);
    sp.floor = -9;
    const size = 7 + 2 * Math.round(9 * h * (this.ctx.settings.calm ? 0.6 : 1)) + (h > 0.8 && !this.ctx.settings.calm ? (Math.floor(now * 12) % 2) * 2 : 0);
    sp.brush(STAR, RAY_HOT, 1, size, size);
    sp.hold(b.x, b.y, b.z, 0);
    // линза заострена: малая звезда у самой башни
    sp.brush(STAR, RAY_HOT, 1, 7, 7);
    sp.hold(a.x, a.y, a.z, 0);
    if (!spit || rnd() > 0.25 + 0.75 * h) return;
    sp.floor = f.y;
    // искры вылетают с другой стороны
    sp.brush(SPARKLE, RAY_HOT, 0.4, 2, 1, 6, 1);
    sp.put(b.x, b.y, b.z, ux * (3 + rnd() * 3) + (rnd() - 0.5), 0.6 + rnd() * 1.4, uz * (3 + rnd() * 3) + (rnd() - 0.5));
    if (h > 0.8 && rnd() < 0.3) {
      sp.brush(PUFF, SMOKE, 0.7, 4, 9, -1.2, 1);
      sp.put(b.x, b.y + 0.2, b.z, 0.2, 0.7, -0.2);
    }
  }
}
