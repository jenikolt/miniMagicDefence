// Гибель, стройка, поломка, удары по замку и его падение.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Relay, SimEvent, Tower, TowerKind } from '../sim/schema';
import { MAX_CRYSTALS, SOURCE_TOP, groundY } from '../core/layout';
import { clamp, ease } from '../core/anim';
import type { Beams } from './beams';
import { DUST, EMBER, FROST, FROST_HOT, HOT, IRON, LIGHT_OF, MANA, MANA_HOT, SMOKE, SPARK, SPARK_HOT, STONE, STONE_DARK, TINT, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { Glass } from './glass';
import type { Clocks } from './pool';
import { COLUMN, type Ribbons } from './ribbons';
import { CRUMB, FIRE, SHARD, SMOKE as PUFF, SPARKLE, STAR, type Sprites } from './sprites';
type Ev<K extends SimEvent['e']> = Extract<SimEvent, { e: K }>;
const WHITE: RGB = [1, 1, 1];
/** Падение замка: лучи гаснут, источник втягивает ману, вырывается, угасает. Секунды. */
const DIM = 0.22,
  PULL = 0.9,
  BURST = 2.1,
  END = 5;
export class Scenes {
  /** Осталось частиц на этот кадр: сотня смертей разом не съест запас. */
  private left = 0;
  private quake = 0;
  private fall = -1;
  private step = 0;
  private mote = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private glass: Glass;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private beams: Beams,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
  ) {
    this.glass = new Glass(ctx, sp, spots, this.burst.bind(this), k => this.lamp(k), rich);
  }
  reset() {
    this.fall = -1;
    this.quake = 0;
    // продолжили уже павшую оборону: лучей нет, только дым
    if (this.ctx.sim.state.phase === 'over') {
      this.fall = END;
      this.beams.off();
    }
  }
  /** Россыпь: n частиц текущей кистью из точки во все стороны. */
  private burst(n: number, x: number, y: number, z: number, v: number, up: number, delay = 0, spread = 0) {
    const { rnd, sp } = this;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283,
        q = v * (0.35 + 0.65 * rnd()),
        s = Math.sin(a),
        c = Math.cos(a);
      sp.put(x + s * spread, y, z + c * spread, s * q, up * (0.4 + 0.8 * rnd()), c * q, delay, 0, 0.6 + rnd() * 0.6);
    }
  }
  /** Враг рассыпается тем, что его убило. */
  death(e: Ev<'death'>) {
    if (!this.ctx.stage.sees(e.x, e.z, 1)) return;
    const { sp } = this,
      big = e.kind === 'armor' ? 1.5 : e.kind === 'pack' ? 0.7 : 1,
      f = this.ctx.entities.enemy(e.enemy),
      g = groundY(this.ctx.sim.level, e.x, e.z),
      y = g + (f ? f.h : 1) * 0.5,
      n = this.take(Math.ceil(9 * big * this.rich));
    if (!n) return;
    sp.floor = g;
    if (e.by === 'spark') {
      sp.brush(SPARKLE, SPARK, 0.55, 3, 1, 8, 2);
      this.burst(n, e.x, y, e.z, 3.4, 3);
      sp.brush(SPARKLE, SPARK_HOT, 0.3, 2, 1, 0, 4);
      this.burst(n >> 1, e.x, y, e.z, 4, 1);
    } else if (e.by === 'flame') {
      sp.brush(SPARKLE, EMBER, 0.95, 2, 1, -1.5, 2);
      this.burst(n, e.x, y, e.z, 1.6, 1.6);
      sp.brush(FIRE, WHITE, 0.45, 8 * big, 4, -2);
      this.burst(Math.min(3, n >> 1), e.x, y - 0.2, e.z, 0.5, 0.7, 0, 0.15);
    } else {
      sp.brush(SHARD, FROST, 0.65, 7, 4, 9);
      this.burst(n, e.x, y, e.z, 2.2, 2.6);
      sp.brush(SPARKLE, FROST_HOT, 0.6, 2, 1, 1, 2);
      this.burst(n >> 1, e.x, y, e.z, 1.4, 1);
    }
    if (e.kind === 'armor') {
      sp.brush(CRUMB, IRON, 0.8, 3, 2, 10);
      this.burst(Math.ceil(5 * this.rich), e.x, y, e.z, 1.8, 3);
    }
  }
  private take(n: number) {
    const k = this.left > 60 ? n : this.left > 0 ? Math.min(n, 3) : 0;
    this.left -= k;
    return k;
  }
  /** Удар врага: крошка из стены там, где он стоит. */
  strike(e: Ev<'strike'>) {
    const f = this.ctx.entities.enemy(e.enemy);
    if (!f || !this.ctx.stage.sees(f.x, f.z, 1)) return;
    const { sp, rnd } = this,
      home = e.prey === 'castle',
      c = this.ctx.sim.level.castle,
      t = home ? null : this.post(e.prey as number),
      tx = (t ? t.cell.x : c.x) + 0.5,
      tz = (t ? t.cell.z : c.z) + 0.5,
      dx = tx - f.x,
      dz = tz - f.z,
      d = Math.hypot(dx, dz) || 1,
      n = this.take(Math.ceil(4 * this.rich));
    if (home && this.quake <= 0) {
      this.quake = 0.45;
      this.ctx.stage.shake(clamp(e.amount * 0.012, 0.07, 0.22));
    }
    if (!n) return;
    const x = f.x + (dx / d) * 0.45,
      z = f.z + (dz / d) * 0.45,
      y = f.y + f.h * 0.6;
    sp.floor = f.y;
    if (t && !('kind' in t)) sp.brush(SHARD, FROST_HOT, 0.6, 5, 3, 9);
    else sp.brush(CRUMB, STONE, 0.6, 3, 2, 9);
    for (let i = 0; i < n; i++) sp.put(x, y, z, (-dx / d) * 1.4 + (rnd() - 0.5) * 2, 1 + rnd() * 2, (-dz / d) * 1.4 + (rnd() - 0.5) * 2, 0.22, 0, 0.7 + rnd() * 0.5);
    sp.brush(PUFF, DUST, 0.55, 6, 11, -0.4, 2);
    sp.put(x, y - 0.1, z, 0, 0.4, 0, 0.22);
  }
  /** Башня или призма: номера общие. */
  private post(id: number): Tower | Relay | null {
    for (const r of this.ctx.sim.state.relays) if (r.id === id) return r;
    return this.tower(id);
  }
  private tower(id: number): Tower | null {
    for (const t of this.ctx.sim.state.towers) if (t.id === id) return t;
    return null;
  }
  built(id: number, kind: TowerKind | 'relay') {
    if (kind === 'relay') {
      const r = this.post(id);
      if (r) this.glass.built(r.cell);
      return;
    }
    const t = this.tower(id);
    if (!t) return;
    const { sp } = this,
      x = t.cell.x + 0.5,
      z = t.cell.z + 0.5,
      y = groundY(this.ctx.sim.level, x, z);
    sp.floor = y;
    sp.brush(PUFF, DUST, 0.7, 7, 13, -0.3, 3, true);
    this.burst(Math.ceil(12 * this.rich), x, y + 0.15, z, 2.4, 0.4, 0.05, 0.4);
    sp.brush(CRUMB, STONE, 0.6, 2, 2, 9, 0, true);
    this.burst(Math.ceil(8 * this.rich), x, y + 0.2, z, 2, 2.6, 0, 0.35);
    sp.brush(SPARKLE, TINT[t.kind], 0.8, 2, 1, -2.5, 1, true);
    this.burst(Math.ceil(10 * this.rich), x, y + 0.6, z, 0.7, 1.4, 0.22, 0.4);
    this.spots.put(RING, x, y, z, 0.4, 1.35, TINT[t.kind], 0.5, 0.1, true);
    this.ctx.flashes.pop(x, y + 1.2, z, TINT_LIGHT(t.kind), this.lamp(1), 0.45);
  }
  upgraded(id: number) {
    const t = this.tower(id),
      m = this.ctx.entities.muzzle(id);
    if (!t || !m) return;
    const { sp } = this,
      y = groundY(this.ctx.sim.level, m.x, m.z);
    sp.floor = y;
    // виток искр поднимается от основания к вершине и раскрывается звездой
    const n = Math.ceil(26 * this.rich);
    for (let i = 0; i < n; i++) {
      const k = i / n,
        a = k * 15,
        hot = i % 3 === 0;
      sp.brush(SPARKLE, hot ? HOT[t.kind] : TINT[t.kind], 0.6, hot ? 3 : 2, 1, -0.8, 0, true);
      sp.put(m.x + Math.sin(a) * 0.55, y + k * (m.y - y), m.z + Math.cos(a) * 0.55, Math.cos(a) * 0.3, 0.3, -Math.sin(a) * 0.3, k * 0.38);
    }
    sp.brush(STAR, HOT[t.kind], 0.24, 25, 9, 0, 0, true);
    sp.put(m.x, m.y, m.z, 0, 0, 0, 0.38);
    sp.brush(SPARKLE, HOT[t.kind], 0.7, 2, 1, 5, 1.5, true);
    this.burst(Math.ceil(14 * this.rich), m.x, m.y, m.z, 2.6, 2.4, 0.38);
    this.spots.put(RING, m.x, y, m.z, 0.3, 1.2, TINT[t.kind], 0.45, 0, true);
    this.spots.put(RING, m.x, y, m.z, 0.4, 2, HOT[t.kind], 0.55, 0.38, true);
    this.ctx.flashes.pop(m.x, m.y + 0.3, m.z, TINT_LIGHT(t.kind), this.lamp(1.6), 0.8);
  }
  gone(e: Ev<'gone'>) {
    const { kind } = e;
    if (kind === 'relay') return this.glass.gone(e.cell, e.why === 'sold');
    const { sp } = this,
      x = e.cell.x + 0.5,
      z = e.cell.z + 0.5,
      y = groundY(this.ctx.sim.level, x, z);
    sp.floor = y;
    if (e.why === 'sold') {
      sp.brush(SPARKLE, MANA, 0.9, 2, 1, -2.2, 1, true);
      this.burst(Math.ceil(16 * this.rich), x, y + 0.5, z, 0.9, 1.6, 0.05, 0.3);
      sp.brush(PUFF, DUST, 0.6, 6, 11, -0.3, 3, true);
      this.burst(Math.ceil(7 * this.rich), x, y + 0.1, z, 1.6, 0.4, 0.15, 0.3);
      return;
    }
    // магия вырывается, камни летят, дым остаётся
    sp.brush(STAR, HOT[kind], 0.16, 27, 11);
    sp.put(x, y + 1.3, z, 0, 0, 0);
    sp.brush(CRUMB, STONE, 1, 4, 3, 10);
    this.burst(Math.ceil(12 * this.rich), x, y + 0.9, z, 3, 4, 0, 0.25);
    sp.brush(CRUMB, STONE_DARK, 0.9, 3, 2, 10);
    this.burst(Math.ceil(12 * this.rich), x, y + 0.5, z, 2.4, 3, 0.05, 0.3);
    sp.brush(SPARKLE, TINT[kind], 0.8, 3, 1, 5, 1.5);
    this.burst(Math.ceil(16 * this.rich), x, y + 1.4, z, 3.6, 3);
    sp.brush(FIRE, WHITE, 0.5, 13, 19, -2, 3);
    if (kind === 'flame') this.burst(Math.ceil(7 * this.rich), x, y + 1, z, 2, 1.6);
    sp.brush(PUFF, DUST, 1.5, 13, 23, -0.9, 2);
    this.burst(Math.ceil(13 * this.rich), x, y + 0.3, z, 1.8, 0.8, 0.1, 0.3);
    this.spots.put(RING, x, y, z, 0.3, 2.1, TINT[kind], 0.45);
    this.ctx.flashes.pop(x, y + 1.2, z, TINT_LIGHT(kind), this.lamp(2.4), 0.6);
    this.ctx.marks.add('crack', x, z, 1.1, 0.9);
    this.ctx.marks.add('scorch', x, z, 1.2, 0.5);
    this.ctx.stage.shake(0.45);
  }
  private heart(v: THREE.Vector3, y = SOURCE_TOP - 0.6) {
    const c = this.ctx.sim.level.castle;
    return v.set(c.x + 0.5, y, c.z + 0.5);
  }
  /** Источник усилен. */
  source() {
    const { sp } = this,
      p = this.heart(this.a);
    sp.floor = -9;
    sp.brush(STAR, MANA_HOT, 0.3, 37, 15, 0, 0, true);
    sp.put(p.x, p.y, p.z, 0, 0, 0);
    sp.brush(SPARKLE, MANA_HOT, 1.1, 3, 1, 5, 1, true);
    this.burst(Math.ceil(34 * this.rich), p.x, p.y, p.z, 3, 4.5);
    // волна доходит до каждого кристалла
    for (const c of this.ctx.sim.state.crystals) this.gem(c.id, 0.25);
    this.spots.put(RING, p.x, 0, p.z, 2.6, 5.5, MANA, 0.8, 0.15, true);
    this.ctx.flashes.pop(p.x, p.y + 0.6, p.z, LAMP_MANA, this.lamp(2.4), 0.9);
  }
  /** Новый кристалл зажёгся. */
  gem(id: number, delay = 0) {
    const p = this.ctx.entities.crystal(id);
    if (!p) return;
    this.sp.floor = -9;
    this.sp.brush(STAR, MANA_HOT, 0.25, 17, 7, 0, 0, true);
    this.sp.put(p.x, p.y, p.z, 0, 0, 0, delay);
    this.sp.brush(SPARKLE, MANA, 0.7, 2, 1, 3, 1.5, true);
    this.burst(Math.ceil(9 * this.rich), p.x, p.y, p.z, 1.6, 1.8, delay);
  }
  lamp(k: number) {
    return this.ctx.settings.calm ? k * 0.4 : k;
  }
  start() {
    this.fall = 0;
    this.step = 0;
  }
  update(dt: number, game: number) {
    this.left = this.ctx.quality.level === 2 ? 150 : 90;
    this.quake -= game;
    if (this.fall < 0) {
      // источник дышит: редкие искры вверх
      if ((this.mote += dt * 5) > 1) {
        this.mote = 0;
        const p = this.heart(this.a);
        if (!this.ctx.stage.sees(p.x, p.z, 2)) return;
        this.sp.floor = -9;
        this.sp.brush(SPARKLE, MANA, 1.5, 2, 1, -0.3, 0.6, true);
        this.sp.put(p.x + (this.rnd() - 0.5) * 0.7, p.y, p.z + (this.rnd() - 0.5) * 0.7, 0, 0.8, 0);
      }
      return;
    }
    const was = this.fall,
      t = (this.fall += dt),
      { sp, rnd } = this,
      p = this.heart(this.a),
      n = this.ctx.sim.state.crystals.length;
    // 1. кристаллы гаснут по одному
    while (this.step < MAX_CRYSTALS && t > 0.15 + this.step * DIM) {
      const q = this.beams.snuff(this.step);
      if (q && this.step < n) {
        sp.floor = -9;
        sp.brush(STAR, MANA_HOT, 0.14, 15, 5, 0, 0, true);
        sp.put(q.x, q.y, q.z, 0, 0, 0);
        sp.brush(SPARKLE, MANA, 0.9, 2, 1, 7, 1, true);
        this.burst(Math.ceil(10 * this.rich), q.x, q.y, q.z, 1.5, 1.5);
      }
      this.step++;
    }
    // 2. источник втягивает ману
    if (t > PULL && t < BURST - 0.15)
      for (let i = 130 * dt * this.rich; i > rnd(); i--) {
        const a = rnd() * 6.283,
          r = 2 + rnd() * 1.6,
          life = 0.45,
          h = rnd() * 2 - 0.6;
        sp.floor = -9;
        sp.brush(SPARKLE, MANA_HOT, life, 1, 3, 0, 0, true);
        sp.put(p.x + Math.sin(a) * r, p.y + h, p.z + Math.cos(a) * r, (-Math.sin(a) * r) / life, -h / life, (-Math.cos(a) * r) / life);
      }
    // 3. вырывается
    if (was <= BURST && t > BURST && was < END) {
      this.ctx.stage.shake(1);
      this.ctx.flashes.pop(p.x, p.y + 1.5, p.z, LAMP_MANA, this.lamp(3.2), 1.6);
      sp.floor = 0;
      sp.brush(STAR, MANA_HOT, 0.3, 61, 23, 0, 0, true);
      sp.put(p.x, p.y, p.z, 0, 0, 0);
      sp.brush(SPARKLE, MANA_HOT, 2.6, 3, 1, 5, 0.5, true);
      this.burst(Math.ceil(70 * this.rich), p.x, p.y, p.z, 5, 9);
      sp.brush(CRUMB, STONE, 1.4, 4, 3, 9, 0, true);
      this.burst(Math.ceil(26 * this.rich), p.x, p.y - 0.8, p.z, 4, 5, 0, 0.8);
      sp.brush(PUFF, DUST, 2.2, 14, 30, -0.8, 1.6, true);
      this.burst(Math.ceil(26 * this.rich), p.x, 0.6, p.z, 4, 1, 0.1, 2.4);
      this.spots.put(RING, p.x, 0, p.z, 2.4, 9, MANA, 0.9, 0, true);
      this.spots.put(RING, p.x, 0, p.z, 2.2, 6, MANA, 1.1, 0.25, true);
    }
    if (t > BURST && t < END - 0.6) {
      const k = (t - BURST) / (END - 0.6 - BURST),
        w = 20 * ease.out(clamp(k * 8, 0, 1)) * (1 - ease.in(k));
      this.b.copy(p);
      this.b.y += 13 * ease.out(clamp(k * 5, 0, 1));
      p.y -= 0.4;
      if (w > 1) this.lines.hold(p, this.b, MANA, w, COLUMN, 0, t * 90);
    }
    // 4. остаются дым и редкие искры
    if (t > BURST + 0.6 && (this.mote += dt * 5) > 1) {
      this.mote = 0;
      sp.floor = -9;
      sp.brush(PUFF, SMOKE, 2.2, 6, 15, -0.5, 0.6, true);
      sp.put(p.x + (rnd() - 0.5) * 1.6, SOURCE_TOP - 1.2, p.z + (rnd() - 0.5) * 1.6, 0.3, 0.9, -0.3);
      if (rnd() < 0.4) {
        sp.brush(SPARKLE, MANA, 1.2, 2, 1, 3, 0, true);
        this.burst(2, p.x, SOURCE_TOP - 1, p.z, 0.8, 2);
      }
    }
  }
}
const LAMP_MANA = 0x4fe3d0;
const TINT_LIGHT = (k: keyof typeof LIGHT_OF) => LAMPS[LIGHT_OF[k]];
const LAMPS = [0xb78bff, 0xff8a3c, 0x8fd8ff, LAMP_MANA];
