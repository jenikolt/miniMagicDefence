// Выстрелы путей Искры, Пламени и Стужи: Гроза и Разряд, Река и Жерло, Вьюга и Оковы. Ветер, земля и лучи — paths-wind.ts.
// Каждый путь узнают по форме и ритму: длинный ветвистый хвост против одного удара, русло против фонтана, метель против клыков.
import type { Ctx } from '../core/types';
import type { SimEvent } from '../sim/schema';
import { groundY } from '../core/layout';
import { CLAY_DARK, EMBER, FROST, FROST_HOT, LIGHT_OF, SMOKE, SPARK, SPARK_HOT, type RGB } from './colors';
import { ICE, RING, type Decals } from './decals';
import { WindPaths } from './paths-wind';
import type { Clocks, Later } from './pool';
import { SMITE, type Ribbons } from './ribbons';
import { CLOD, FIRE, ROCK, SHARD, SMOKE as PUFF, SPARKLE, SPIKE, STAR, type Sprites } from './sprites';
import { FANG, ORBIT } from './sprites-paths';
import { CRATER, steps } from './spots-magic';
import { BLIZZARD } from './spots-paths';
type Shot = Extract<SimEvent, { e: 'shot' }>;
type P = { x: number; y: number; z: number };
const WHITE: RGB = [1, 1, 1],
  FANGS: RGB = [0.56, 0.72, 0.8],
  SNOW: RGB = [0.72, 0.8, 0.84],
  /** Секунд: сгусток, бомба Жерла, ледяное копьё, звено Грозы; через столько загорается следующий пожар Реки. */
  FLY = 0.26,
  LANCE = 0.13,
  LINK = 0.045;
export const FLOW = 0.11;
export class Paths {
  private wind: WindPaths;
  private p = { x: 0, y: 0, z: 0 };
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
    /** Глухие вспышки под землёй — общие с обычной Глубиной. */
    buried: (e: Shot, r: number, when: (q: number) => number) => void,
  ) {
    this.wind = new WindPaths(ctx, sp, spots, later, clock, rnd, rich, buried);
  }
  /** true — выстрел нарисован; башня без пути бьёт по-старому. */
  shot(e: Shot, m: P, y: number, power: number, lush: number) {
    if (!e.path) return false;
    const a = e.path === 'a';
    if (e.kind === 'spark') a ? this.storm(e, m, power, lush) : this.smite(e, m, power, lush);
    else if (e.kind === 'flame') a ? this.river(e, m, y, power, lush) : this.vent(e, m, y, power, lush);
    else if (e.kind === 'frost') a ? this.blizzard(e, m, y, lush) : this.shackles(e, m, y, power, lush);
    else return this.wind.shot(e, m, y, power, lush);
    return true;
  }
  private light(x: number, y: number, z: number, kind: 'spark' | 'flame' | 'frost', power: number, life: number, delay = 0) {
    this.later.add(this.clock.game + delay, x, y, z, LIGHT_OF[kind], power, life, 0);
  }
  /** Гроза: тонкая цепь бежит от цели к цели и нигде не слабеет, от каждого звена в сторону отходит ветвь; потом цепь мигает ещё раз. */
  private storm(e: Shot, m: P, power: number, lush: number) {
    const { sp, p, rnd, lines } = this,
      n = Math.min(12, e.hits.length),
      again = lush > 0.45 && this.rich > 0.5 && !this.ctx.settings.calm;
    p.x = m.x;
    p.y = m.y;
    p.z = m.z;
    for (let i = 0; i < n; i++) {
      const f = this.ctx.entities.enemy(e.hits[i]);
      if (!f) continue;
      const x = f.x,
        y = f.y + f.h * 0.65,
        z = f.z,
        d = i * LINK;
      lines.bolt(p.x, p.y, p.z, x, y, z, SPARK, 3, 5, rnd() * 99, d, 0.36);
      if (again) lines.bolt(p.x, p.y, p.z, x, y, z, SPARK, 2, 7, rnd() * 99, 0.3 + d * 0.6, 0.14);
      // ветвь уходит вбок и вниз, в землю: по ним Грозу видно целиком, как дерево
      for (let j = lush > 0.6 && this.rich > 0.5 ? 2 : i % 2 && lush < 0.4 ? 0 : 1; j > 0; j--) {
        const k = 0.35 + 0.45 * rnd(),
          a = rnd() * 6.28,
          l = 0.7 + rnd() * 0.9,
          bx = p.x + (x - p.x) * k,
          by = p.y + (y - p.y) * k,
          bz = p.z + (z - p.z) * k;
        lines.bolt(bx, by, bz, bx + Math.sin(a) * l, by + (j > 1 ? 0.8 : -0.25), bz + Math.cos(a) * l, SPARK, 2, 4, rnd() * 99, d + 0.03, 0.26);
      }
      sp.floor = f.y;
      sp.brush(STAR, SPARK_HOT, 0.12, 9, 5);
      sp.put(x, y, z, 0, 0, 0, d);
      sp.brush(SPARKLE, SPARK, 0.4, 2, 1, 9, 1.5);
      for (let j = Math.ceil(2 * this.rich * lush); j > 0; j--) sp.put(x, y, z, (rnd() - 0.5) * 3.4, 1 + rnd() * 2, (rnd() - 0.5) * 3.4, d);
      if (i % 4 === 0) this.light(x, y + 0.4, z, 'spark', 0.55 * power * lush, 0.24, d);
      p.x = x;
      p.y = y;
      p.z = z;
    }
  }
  /** Разряд: одна толстая молния крупными изломами, у цели — вспышка, кольцо по земле и выбитые искры. */
  private smite(e: Shot, m: P, power: number, lush: number) {
    const { sp, p, rnd } = this,
      calm = this.ctx.settings.calm;
    p.x = m.x;
    p.y = m.y;
    p.z = m.z;
    for (let i = 0; i < Math.min(3, e.hits.length); i++) {
      const f = this.ctx.entities.enemy(e.hits[i]);
      if (!f) continue;
      const x = f.x,
        y = f.y + f.h * 0.55,
        z = f.z,
        d = i * 0.07;
      this.lines.bolt(p.x, p.y, p.z, x, y, z, SPARK, i ? 6 : 8, i ? 7 : 11, rnd() * 99, d, i ? 0.26 : 0.34, SMITE);
      sp.floor = f.y;
      sp.brush(STAR, SPARK_HOT, 0.16, (i ? 17 : 27) - (calm ? 8 : 0), 9);
      sp.put(x, y, z, 0, 0, 0, d);
      if (!i || lush > 0.4) this.spots.put(RING, x, f.y, z, 0.2, i ? 0.7 : 1.05, SPARK, 0.3, d);
      sp.brush(SPARKLE, SPARK_HOT, 0.55, 3, 1, 10, 1);
      for (let j = Math.ceil((i ? 6 : 13) * this.rich * lush); j > 0; j--) {
        const a = rnd() * 6.28,
          v = 2 + rnd() * 3;
        sp.put(x, y, z, Math.sin(a) * v, 1.5 + rnd() * 3.2, Math.cos(a) * v, d, 0, 0.6 + rnd() * 0.6);
      }
      if (!i) {
        this.light(x, y + 0.5, z, 'spark', 1.5 * power * lush, 0.28);
        this.ctx.marks.add('scorch', x, z, 0.45, 0.3);
      }
      p.x = x;
      p.y = y;
      p.z = z;
    }
  }
  /** Огненная река: сгусток падает в начало русла, огонь пробегает по земле до конца полосы. Само русло — по State.fires. */
  private river(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      { fires } = this.ctx.sim.state,
      g = 9;
    let first = -1,
      last = -1;
    for (let i = fires.length - 1; i >= 0; i--)
      if (fires[i].tower === e.tower && Math.abs(fires[i].x - x) < 1e-3 && Math.abs(fires[i].z - z) < 1e-3) {
        first = last = i;
        break;
      }
    while (first >= 0 && last + 1 < fires.length && fires[last + 1].tower === e.tower) last++;
    sp.floor = y;
    sp.brush(FIRE, WHITE, FLY * 1.1, 11 * power, 13 * power, g, 0, false, false);
    sp.put(m.x, m.y, m.z, (x - m.x) / FLY, (y + 0.2 - m.y) / FLY + (g * FLY) / 2, (z - m.z) / FLY, 0, 0.8);
    this.light(x, y + 0.6, z, 'flame', 0.6 * power * lush, 0.5, FLY);
    if (first < 0) return;
    const a = fires[first],
      b = fires[last],
      l = Math.hypot(b.x - a.x, b.z - a.z),
      T = FLOW * (last - first) + 0.12,
      ux = l ? (b.x - a.x) / l : 0,
      uz = l ? (b.z - a.z) / l : 0,
      // вал огня катится по руслу и поднимает низкие языки по обе стороны
      n = Math.ceil(16 * this.rich * Math.max(0.4, lush));
    for (let i = 0; i < n; i++) {
      const k = i / n,
        side = (i % 2 ? 1 : -1) * a.r * (0.15 + 0.5 * rnd()),
        px = a.x + ux * l * k - uz * side,
        pz = a.z + uz * l * k + ux * side,
        top = i % 5 === 0;
      sp.floor = groundY(this.ctx.sim.level, px, pz);
      sp.brush(FIRE, WHITE, 0.42, (top ? 10 : 13) * power, 6, -1.4, 1.5, false, !top);
      sp.put(px, sp.floor + (top ? 0.4 : 0.15), pz, ux * 2.6, 0.7 + rnd() * 0.6, uz * 2.6, FLY + k * T, 0.3, 0.7 + rnd() * 0.5);
    }
    sp.brush(SPARKLE, EMBER, 0.7, 2, 1, 3, 1);
    for (let i = Math.ceil(9 * this.rich * lush); i > 0; i--) {
      const k = rnd();
      sp.put(a.x + ux * l * k, y + 0.2, a.z + uz * l * k, ux * 2 + (rnd() - 0.5) * 2, 1.4 + rnd() * 2, uz * 2 + (rnd() - 0.5) * 2, FLY + k * T);
    }
    for (let i = first; i <= last; i++) this.ctx.marks.add('scorch', fires[i].x, fires[i].z, fires[i].r * 0.6, 0.3);
  }
  /** Жерло: тяжёлый раскалённый ком навесом, потом земля бьёт вверх фонтаном камней. */
  private vent(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd, rich } = this,
      { x, z } = e.at,
      r = Math.max(0.8, e.r),
      g = 30,
      T = FLY;
    sp.floor = -9;
    sp.brush(PUFF, SMOKE, 0.7, 7, 15, -1.6, 1.5, false, false);
    for (let i = 0; i < 3; i++) sp.put(m.x, m.y + 0.1, m.z, (rnd() - 0.5) * 1.4, 1.2 + i * 0.5, (rnd() - 0.5) * 1.4, i * 0.04);
    sp.brush(ROCK, WHITE, T, 15, 17, g);
    sp.put(m.x, m.y, m.z, (x - m.x) / T, (y + 0.2 - m.y) / T + (g * T) / 2, (z - m.z) / T, 0, 2.6);
    steps(this.ctx.sim.level, x, z, r, h => {
      this.spots.put(RING, x, h, z, 0.3, r, EMBER, 0.32, T);
      if (lush > 0.3) this.spots.put(CRATER, x, h, z, r * 0.95, r * 0.95, EMBER, 1.9, T);
    });
    sp.floor = y;
    sp.brush(STAR, [1.8, 1.25, 0.5], 0.13, this.ctx.settings.calm ? 21 : 37, 15);
    sp.put(x, y + 0.4, z, 0, 0, 0, T);
    // столб узкий и короткий, камни летят высоко и падают по всему кругу
    sp.brush(FIRE, WHITE, 0.34, 15 * power, 7, 7, 0, false, false);
    for (let i = 0; i < 5; i++) sp.put(x + (rnd() - 0.5) * 0.3, y + 0.2, z + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.6, 3.6 + i * 0.9, (rnd() - 0.5) * 0.6, T + i * 0.02, 0.4);
    const n = Math.ceil(17 * rich * Math.max(0.4, lush));
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + rnd(),
        up = 4.5 + rnd() * 3,
        v = (r * Math.sqrt((i + 0.6) / n) * 13) / (2 * up);
      if (i % 3 === 0) sp.brush(ROCK, WHITE, 0.9, 7, 5, 13);
      else sp.brush(CLOD, i % 2 ? CLAY_DARK : [0.5, 0.14, 0.04], 0.9, 6, 4, 13, 0, false, i % 2 > 0);
      sp.put(x, y + 0.2, z, Math.sin(a) * v, up, Math.cos(a) * v, T, 2.6, (up * 2) / 13 / 0.9);
    }
    sp.brush(FIRE, WHITE, 0.45, 14 * power, 19 * power, -2, 3.5);
    for (let i = Math.ceil(8 * rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        v = r * 3.4 * Math.sqrt(rnd());
      sp.put(x, y + 0.2, z, Math.sin(a) * v, 0.6 + rnd(), Math.cos(a) * v, T, 0.3, 0.7 + rnd() * 0.5);
    }
    sp.brush(PUFF, SMOKE, 1.1, 8, 19, -1.8, 1.2);
    for (let i = Math.ceil(4 * rich); i > 0; i--) sp.put(x + rnd() - 0.5, y + 0.7, z + rnd() - 0.5, 0.3, 1.5 + rnd(), -0.3, T + 0.14 + rnd() * 0.1);
    this.light(x, y + 0.9, z, 'flame', 1.5 * power * lush, 0.45, T);
    this.ctx.marks.add('scorch', x, z, r * 0.9, 0.6);
    if (lush > 0.6) this.ctx.stage.shake(0.1);
  }
  /** Вьюга: снег долго кружит по широкому кругу, земля белеет позёмкой; ни зубцов, ни шипов. */
  private blizzard(e: Shot, m: P, y: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      r = Math.max(1, e.r),
      T = LANCE,
      dim = lush > 0.7 ? 0 : lush > 0.4 ? 1 : 2;
    sp.floor = -9;
    sp.brush(SPARKLE, SNOW, T * 1.4, 3, 2);
    for (let i = Math.ceil(8 * this.rich); i > 0; i--) sp.put(m.x, m.y, m.z, (x - m.x + (rnd() - 0.5) * r) / T, (y + 1 - m.y) / T, (z - m.z + (rnd() - 0.5) * r) / T, rnd() * 0.08);
    steps(this.ctx.sim.level, x, z, r, h => this.spots.put(BLIZZARD, x, h, z, r, r, FROST, 1.7, T, false, dim));
    const n = Math.ceil((14 + r * 14) * this.rich * lush);
    for (let i = 0; i < n; i++) {
      const q = Math.sqrt((i + 0.5) / n),
        // внутри быстрее, как в воронке; треть снега — поверх голов, остальной между фигурами
        w = -(2.1 + 1.6 * (1 - q));
      sp.brush(ORBIT, i % 4 ? SNOW : FROST_HOT, 1.25, i % 3 ? 4 : 5, 3, w, 0.05, false, i % 3 > 0);
      sp.put(x, y + 0.15 + rnd() * (1.9 - q), z, r * q * 0.98, i * 2.4, 0.25 * rnd(), T + rnd() * 0.3, 0, 0.8 + rnd() * 0.4);
    }
    sp.floor = y;
    sp.brush(PUFF, [0.34, 0.42, 0.5], 1, 8, 17, -0.2, 1.6);
    for (let i = Math.ceil(7 * this.rich * lush); i > 0; i--) {
      const a = rnd() * 6.28,
        q = r * (0.35 + 0.6 * rnd());
      sp.put(x + Math.sin(a) * q, y + 0.2, z + Math.cos(a) * q, Math.cos(a) * 1.8, 0.25, -Math.sin(a) * 1.8, T + rnd() * 0.4);
    }
    this.light(x, y + 0.8, z, 'frost', 0.6 * lush, 0.6, T);
    this.ctx.marks.add('frost', x, z, r * 0.95, 0.3);
  }
  /** Оковы: одно тяжёлое копьё льда; у ног каждого, кого оно сковало, смыкаются два клыка и стоят, пока враг не вырвется. */
  private shackles(e: Shot, m: P, y: number, power: number, lush: number) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      r = Math.max(0.6, e.r),
      T = LANCE,
      dim = lush > 0.6 ? 1 : 2;
    sp.floor = y;
    sp.brush(SHARD, FROST_HOT, T, 21, 25);
    sp.put(m.x, m.y, m.z, (x - m.x) / T, (y + 0.2 - m.y) / T, (z - m.z) / T);
    steps(this.ctx.sim.level, x, z, r, h => this.spots.put(ICE, x, h, z, 0.2, r, FROST, 0.8, T, false, dim));
    let left = Math.ceil(10 * Math.max(0.4, lush));
    for (let i = 0; i < e.hits.length && left > 0; i++) {
      const f = this.ctx.entities.enemy(e.hits[i]);
      if (!f) continue;
      let hold = 0;
      for (const q of this.ctx.sim.state.enemies) if (q.id === e.hits[i]) hold = q.layer === 'ground' ? q.down : 0;
      const g = groundY(this.ctx.sim.level, f.x, f.z),
        d = T + Math.hypot(f.x - x, f.z - z) * 0.05,
        w = 0.17 + f.h * 0.11,
        tall = Math.round(11 + f.h * 5);
      sp.floor = g;
      left--;
      if (hold <= 0) {
        // не сковало (успел упереться или летит) — только осколки
        sp.brush(SHARD, FROST, 0.4, 6, 3, 9);
        for (let j = 0; j < 2; j++) sp.put(f.x, f.y + f.h * 0.4, f.z, (rnd() - 0.5) * 3, 1.5 + rnd(), (rnd() - 0.5) * 3, d);
        continue;
      }
      // на ширину плеч вправо и влево по экрану и чуть к зрителю: корпус и голова открыты
      for (let s = -1; s < 2; s += 2) {
        sp.brush(FANG, FANGS, hold, tall, tall);
        sp.put(f.x + s * w + 0.12, g, f.z - s * w + 0.12, 0, 0, 0, d, s * 1.2);
      }
      sp.brush(SPIKE, FROST, hold, 8, 0, 0, 0, false, false);
      sp.put(f.x + 0.3, g, f.z + 0.3, 0, 0, 0, d + 0.04);
      sp.brush(SHARD, FROST_HOT, 0.45, 7, 3, 9);
      for (let j = Math.ceil(3 * this.rich); j > 0; j--) sp.put(f.x, g + 0.3, f.z, (rnd() - 0.5) * 2.6, 1.6 + rnd() * 1.4, (rnd() - 0.5) * 2.6, d + hold);
    }
    this.light(x, y + 0.6, z, 'frost', 1.1 * power * lush, 0.3, T);
    this.ctx.marks.add('frost', x, z, r * 0.9, 0.5);
  }
}
