// Искра, Пламя, Стужа и горящая земля; остальные башни — attacks-new.ts. Всё по игровому времени: на паузе замирает.
import type { Ctx } from '../core/types';
import type { SimEvent, State } from '../sim/schema';
import { at, groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { EMBER, FROST, FROST_HOT, HOT, SMOKE, SPARK, SPARK_HOT, STEAM, LIGHT_OF, type RGB } from './colors';
import { NewAttacks } from './attacks-new';
import { FLOW, Paths } from './paths';
import { RIVER } from './spots-paths';
import { ICE, type Decals } from './decals';
import { Density } from './density';
import { steps } from './spots-magic';
import type { Clocks, Later } from './pool';
import type { Ribbons } from './ribbons';
import { FIRE, SHARD, SMOKE as PUFF, SPARKLE, SPIKE, STAR, type Sprites } from './sprites';
type Shot = Extract<SimEvent, { e: 'shot' }>;
const WHITE: RGB = [1, 1, 1],
  KINDS: readonly string[] = ['spark', 'flame', 'frost', 'gale', 'depth', 'ray'];
const FLY = 0.26, // секунд летит сгусток огня
  LANCE = 0.13; // секунд летят ледяные осколки
export const FIRES = 40;
export class Attacks {
  /** Пожары, которые уже видели: id и время появления. */
  private ids = new Int32Array(FIRES).fill(-1);
  private born = new Float32Array(FIRES);
  private p = { x: 0, y: 0, z: 0 };
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    /** Густота частиц по качеству, 0..1. */
    private rich: number,
  ) {
    this.more = new NewAttacks(ctx, sp, lines, spots, later, clock, rnd, rich);
    this.paths = new Paths(ctx, sp, lines, spots, later, clock, rnd, rich, (e, r, when) => this.more.buried(e, r, when));
  }
  private paths: Paths;
  private more: NewAttacks;
  private dense = new Density();
  /** Гроза: огонь шипит под дождём. */
  private storm = false;
  reset() {
    this.storm = this.ctx.sim.level.mission.modifiers.includes('storm');
    this.ids.fill(-1);
    this.dense.reset();
    this.more.reset();
    // пожары из сохранения уже разгорелись
    const f = this.ctx.sim.state.fires;
    for (let i = 0; i < Math.min(FIRES, f.length); i++) {
      this.ids[i] = f[i].id;
      this.born[i] = -9;
    }
  }
  private light(x: number, y: number, z: number, kind: 'spark' | 'flame' | 'frost', power: number, life: number, delay = 0) {
    this.later.add(this.clock.game + delay, x, y, z, LIGHT_OF[kind], power, life, 0);
  }
  shot(e: Shot) {
    const m = this.ctx.entities.muzzle(e.tower),
      y = groundY(this.ctx.sim.level, e.at.x, e.at.z);
    if (!m) return;
    if (!this.ctx.stage.sees(e.at.x, e.at.z, 3) && !this.ctx.stage.sees(m.x, m.z, 3)) return;
    if (e.kind === 'ray') return this.more.ray(e);
    this.sp.floor = -9;
    this.sp.brush(STAR, HOT[e.kind], 0.1, 13, 7);
    this.sp.put(m.x, m.y, m.z, 0, 0, 0);
    const power = Math.min(1.5, 0.85 + 0.1 * e.level + 0.35 * e.boost),
      // в гуще поздней волны бьют десятки башен: повтор на том же месте скромнее, враги видны
      lush = this.dense.take(KINDS.indexOf(e.kind), e.at.x, e.at.z, Math.max(0.8, e.r), this.clock.game);
    if (this.paths.shot(e, m, y, power, lush)) return;
    if (e.kind === 'spark') this.spark(e, m, power, lush);
    else if (e.kind === 'flame') this.flame(e, m, y, power, lush);
    else if (e.kind === 'gale') this.more.gale(e, m, y, power, lush);
    else if (e.kind === 'depth') this.more.depth(e, y, power, lush);
    else this.frost(e, m, y, power, lush);
  }
  /** Искра: ломаная от башни по цепи целей, каждое звено чуть позже прежнего. */
  private spark(e: Shot, m: { x: number; y: number; z: number }, power: number, lush: number) {
    const { sp, p, rnd } = this,
      wide = power > 1.05 ? 4 : 3;
    p.x = m.x;
    p.y = m.y;
    p.z = m.z;
    const n = Math.max(1, Math.min(10, e.hits.length));
    for (let i = 0; i < n; i++) {
      const f = e.hits.length ? this.ctx.entities.enemy(e.hits[i]) : null;
      if (!f && i) continue;
      const x = f ? f.x : e.at.x,
        z = f ? f.z : e.at.z,
        y = f ? f.y + f.h * 0.65 : groundY(this.ctx.sim.level, x, z) + 0.4,
        d = i * 0.035;
      this.lines.bolt(p.x, p.y, p.z, x, y, z, SPARK, i > 1 ? wide - 1 : wide, (i ? 4 : 6) * power, rnd() * 99, d, 0.32);
      sp.floor = y - (f ? f.h * 0.65 : 0.4);
      // первый удар — звезда, дальше по цепи всё мельче
      const size = i ? 7 : 13;
      sp.brush(STAR, SPARK_HOT, 0.11, size, 5);
      sp.put(x, y, z, 0, 0, 0, d);
      sp.brush(SPARKLE, SPARK, 0.42, 2, 1, 9, 1.5);
      const q = Math.ceil(4 * this.rich * lush);
      for (let j = 0; j < q; j++) {
        const a = rnd() * 6.28,
          v = 1.5 + rnd() * 2;
        sp.put(x, y, z, Math.sin(a) * v, 1 + rnd() * 2.4, Math.cos(a) * v, d, 0, 0.6 + rnd() * 0.6);
      }
      if (i === 0) this.light(x, y + 0.4, z, 'spark', 0.75 * power * lush, 0.22);
      p.x = x;
      p.y = y;
      p.z = z;
    }
  }
  /** Пламя: сгусток летит дугой и разрастается клубами. */
  private flame(e: Shot, m: { x: number; y: number; z: number }, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      g = 9,
      vx = (x - m.x) / FLY,
      vz = (z - m.z) / FLY,
      vy = (y + 0.2 - m.y) / FLY + (g * FLY) / 2;
    sp.floor = y;
    // сам сгусток — поверх толпы, след и клубы — под ней
    sp.brush(FIRE, WHITE, FLY * 1.1, 15 * power, 17 * power, g, 0, false, false);
    sp.put(m.x, m.y, m.z, vx, vy, vz, 0, 0.8);
    sp.brush(FIRE, WHITE, 0.34, 11 * power, 4, -1.5);
    const n = Math.ceil(12 * this.rich);
    for (let i = 1; i < n; i++) {
      const t = (i / n) * FLY;
      sp.put(m.x + vx * t, m.y + vy * t - (g * t * t) / 2, m.z + vz * t, 0, 0, 0, t, 0.2);
    }
    const r = Math.max(0.5, e.r);
    sp.brush(FIRE, WHITE, 0.6, 12 * power, 17 * power, -3.2, 3);
    for (let i = Math.ceil(9 * this.rich * power * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        v = r * 2.6 * Math.sqrt(rnd());
      sp.put(x, y + 0.35, z, Math.sin(a) * v, 0.8 + rnd() * 2.2, Math.cos(a) * v, FLY, 0.3, 0.6 + rnd() * 0.6);
    }
    // несколько языков поверх голов: видно, куда попало
    sp.brush(FIRE, WHITE, 0.36, 11 * power, 4, -4, 2, false, false);
    for (let i = Math.round(4 * this.rich * lush); i > 0; i--) {
      const a = i * 2.4 + rnd(),
        v = r * 1.3;
      sp.put(x, y + 0.6, z, Math.sin(a) * v, 1.6 + rnd(), Math.cos(a) * v, FLY, 0.3, 0.7 + rnd() * 0.5);
    }
    sp.brush(SPARKLE, EMBER, 0.8, 2, 1, 3, 1);
    for (let i = Math.ceil(7 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        v = 1 + rnd() * 2;
      sp.put(x, y + 0.2, z, Math.sin(a) * v, 2 + rnd() * 2.5, Math.cos(a) * v, FLY, 0, 0.6 + rnd() * 0.7);
    }
    sp.brush(PUFF, SMOKE, 0.9, 6, 13, -1.4, 1);
    for (let i = Math.ceil(2 * this.rich); i > 0; i--) sp.put(x + rnd() - 0.5, y + 0.8, z + rnd() - 0.5, 0.3, 0.7, -0.3, FLY + 0.22);
    this.light(x, y + 0.7, z, 'flame', 0.8 * power * lush, 0.45, FLY);
    this.ctx.marks.add('scorch', x, z, r * 0.8, 0.35);
  }
  /** Стужа: осколки втыкаются, от них расходится шестигранный фронт и встают шипы. */
  private frost(e: Shot, m: { x: number; y: number; z: number }, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      far = Math.hypot(x - m.x, z - m.z) > 0.8,
      T = far ? LANCE : 0,
      r = Math.max(0.6, e.r);
    sp.floor = y;
    if (far) {
      sp.brush(SHARD, FROST_HOT, LANCE, 13, 15);
      for (let i = 0; i < 3; i++) sp.put(m.x + (i - 1) * 0.12, m.y, m.z, (x - m.x) / LANCE, (y + 0.1 - m.y) / LANCE, (z - m.z) / LANCE, i * 0.03);
    }
    const dim = lush > 0.7 ? 0 : lush > 0.4 ? 1 : 2;
    steps(this.ctx.sim.level, x, z, r, h => this.spots.put(ICE, x, h, z, 0.2, r, FROST, 0.95, T, false, dim));
    if (dim < 2) this.spots.put(ICE, x, y, z, 0.2, r, FROST_HOT, 0.95, T, false, 3, true);
    // шипы гуще у края: в середине видно, кого накрыло
    const n = Math.min(16, Math.ceil((5 + r * 4) * this.rich * Math.max(0.5, lush))),
      a0 = rnd() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.28 + rnd() * 0.3,
        q = r * (0.55 + 0.38 * rnd()),
        px = x + Math.sin(a) * q,
        pz = z + Math.cos(a) * q;
      const h = groundY(this.ctx.sim.level, px, pz);
      sp.floor = h;
      // передняя кромка встаёт перед толпой: по частоколу льдин Стужу узнают и в гуще
      const front = px + pz > x + z + r * 0.35;
      sp.brush(SPIKE, FROST, 0.75, (front ? 15 : 12) * Math.min(1.2, power), 0, 0, 0, false, !front);
      sp.put(px, h, pz, 0, 0, 0, T + (q / r) * 0.12, 0, 0.7 + rnd() * 0.5);
    }
    sp.floor = y;
    sp.brush(SHARD, FROST, 0.5, 6, 3, 9);
    for (let i = Math.ceil(5 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28;
      sp.put(x, y + 0.15, z, Math.sin(a) * 1.8, 2 + rnd() * 1.6, Math.cos(a) * 1.8, T);
    }
    this.light(x, y + 0.6, z, 'frost', 0.9 * power * lush, 0.35, T);
    this.ctx.marks.add('frost', x, z, r * 0.9, 0.4);
  }
  /** Горящая земля и горящие враги. */
  update(game: number, s: State) {
    this.more.update(game, s);
    const { sp, rnd } = this,
      { level } = this.ctx.sim,
      now = this.clock.game,
      n = Math.min(FIRES, s.fires.length);
    // чем больше пожаров, тем реже языки: толпа должна читаться
    const thin = Math.min(1, 9 / Math.max(1, s.fires.length)) * this.rich;
    for (let i = 0; i < n; i++) {
      const f = s.fires[i];
      let k = -1,
        spare = 0;
      for (let j = 0; j < FIRES; j++) {
        if (this.ids[j] === f.id) k = j;
        else if (this.ids[j] < 0 || !this.alive(this.ids[j], s)) spare = j;
      }
      if (k < 0) {
        k = spare;
        this.ids[k] = f.id;
        // русло Реки загорается по порядку
        const way = this.flow(s, i),
          prev = way >= -9 && i ? this.ids.indexOf(s.fires[i - 1].id) : -1;
        this.born[k] = prev >= 0 && s.fires[i - 1].tower === f.tower && s.fires[i].id === s.fires[i - 1].id + 1 ? Math.max(now, this.born[prev] + FLOW) : now + FLY * 0.8;
      }
      const force = clamp((now - this.born[k]) * 4, 0, 1) * clamp(f.left * 1.4, 0, 1);
      if (force <= 0 || !this.ctx.stage.sees(f.x, f.z, f.r + 1)) continue;
      const y = groundY(level, f.x, f.z);
      const way = this.flow(s, i),
        river = way >= -9;
      if (river) this.spots.hold(RIVER, f.x, y, f.z, f.r, force, EMBER, way);
      else this.spots.burn(f.x, y, f.z, f.r, force, EMBER);
      sp.floor = y;
      // у Реки огонь низкий и редкий — видно русло; раздутый ветром горит выше и гуще
      if (rnd() < game * (river ? 6 : 15) * (f.fanned ? 1.8 : 1) * f.r * thin * force) {
        const a = rnd() * 6.28,
          q = f.r * (river ? 0.55 : 0.85) * Math.sqrt(rnd());
        sp.brush(FIRE, WHITE, f.fanned ? 0.7 : 0.6, (river ? 7 : 9) + rnd() * 4 + (f.fanned ? 4 : 0), 4, f.fanned ? -3 : -1.6, 1);
        sp.put(f.x + Math.sin(a) * q, y + 0.12, f.z + Math.cos(a) * q, 0, 0.55, 0);
      }
      if (rnd() < game * 3 * f.r * thin * force) {
        sp.brush(SPARKLE, EMBER, 1, 2, 1, -0.8, 0.5);
        sp.put(f.x + (rnd() - 0.5) * f.r, y + 0.3, f.z + (rnd() - 0.5) * f.r, rnd() - 0.5, 1, rnd() - 0.5);
      }
      // на болоте и броде пожар шипит паром, в грозу — понемногу везде
      const g = at(level, level.layers.ground, f.x, f.z),
        wet = g === 3 || g === 4 ? 10 : this.storm ? 2.5 : 0;
      if (wet && rnd() < game * wet * f.r * thin * force) {
        sp.brush(PUFF, STEAM, 1.7, 6, 19, -0.9, 0.8);
        sp.put(f.x + (rnd() - 0.5) * f.r * 1.5, y + 0.15, f.z + (rnd() - 0.5) * f.r * 1.5, 0.3, 1.3, -0.3);
      }
    }
    // горящие: редкий язычок на случайном враге, общий расход не зависит от размера толпы
    const c = s.enemies.length;
    if (c && game > 0)
      for (let i = Math.min(3, 1 + c / 60); i > 0; i--) {
        const e = s.enemies[Math.floor(rnd() * c)];
        if (e.burn <= 0 || rnd() > 0.5) continue;
        const f = this.ctx.entities.enemy(e.id);
        if (!f) continue;
        sp.floor = -9;
        sp.brush(FIRE, WHITE, 0.4, 7, 3, -1.5, 0, false, false);
        sp.put(f.x, f.y + f.h * (0.4 + rnd() * 0.5), f.z, 0, 0.7, 0);
      }
  }
  /** Куда течёт Огненная река в этом пожаре, радианы; −99 — обычный пожар. Полоса лежит в State подряд: номера идут один за другим. */
  private flow(s: State, i: number) {
    const f = s.fires[i];
    let river = false;
    for (const t of s.towers) if (t.id === f.tower) river = t.kind === 'flame' && t.path === 'a';
    if (!river) return -99;
    const p = s.fires[i + 1],
      q = s.fires[i - 1];
    if (p && p.id === f.id + 1 && p.tower === f.tower) return Math.atan2(p.x - f.x, p.z - f.z);
    if (q && q.id === f.id - 1 && q.tower === f.tower) return Math.atan2(f.x - q.x, f.z - q.z);
    return 0;
  }
  private alive(id: number, s: State) {
    for (const f of s.fires) if (f.id === id) return true;
    return false;
  }
}

