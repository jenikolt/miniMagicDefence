// Сочетания стихий: одна короткая подпись на выстрел поверх толпы. Три разные фигуры: колючая звезда льда, огненный виток, излом на латах.
import type { Ctx } from '../core/types';
import type { SimEvent } from '../sim/schema';
import { PPU, groundY } from '../core/layout';
import { EMBER, FROST, FROST_HOT, IRON, LIGHT_OF, RAY_HOT, type RGB } from './colors';
import type { Clocks, Later } from './pool';
import { CRUMB, FIRE, SHARD, SPARKLE, STAR, type Sprites } from './sprites';
import { BURST, PLATE, SPLIT, WHIRL } from './sprites-paths';
type Combo = Extract<SimEvent, { e: 'combo' }>;
const WHITE: RGB = [1, 1, 1],
  /** Не чаще стольких подписей в секунду на одно сочетание: иначе десять Искр рябят. */
  AGAIN = 0.16;
export class Combos {
  private last = { shatter: -9, spread: -9, crack: -9 };
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
  ) {}
  reset() {
    this.last.shatter = this.last.spread = this.last.crack = -9;
  }
  show(e: Combo) {
    if (!this.ctx.stage.sees(e.at.x, e.at.z, 3)) return;
    const now = this.clock.game,
      soon = now - this.last[e.kind] < AGAIN;
    if (soon && !e.first) return;
    this.last[e.kind] = now;
    if (e.kind === 'shatter') this.shatter(e);
    else if (e.kind === 'spread') this.spread(e);
    else this.crack(e);
  }
  /** Лёд на враге лопается от молнии: звезда осколков с пустой серединой, льдинки сыплются. */
  private shatter(e: Combo) {
    const { sp, rnd } = this,
      n = Math.min(3, e.hits.length);
    for (let i = 0; i < n; i++) {
      const f = this.ctx.entities.enemy(e.hits[i]);
      if (!f) continue;
      const y = f.y + f.h * 0.55,
        d = 0.05 + i * 0.05;
      sp.floor = -9;
      sp.brush(BURST, FROST_HOT, 0.4, i ? 27 : 35, i ? 37 : 51, 0);
      sp.put(f.x, y, f.z, 0, 0, 0, d);
      sp.floor = f.y;
      for (let j = Math.ceil((i ? 4 : 9) * this.rich); j > 0; j--) {
        const a = j * 0.7 + rnd() * 0.4,
          v = 2.2 + rnd() * 1.6;
        sp.brush(SHARD, j % 3 ? FROST_HOT : FROST, 0.6, 8, 4, 9);
        sp.put(f.x, y, f.z, Math.sin(a) * v, 1.4 + rnd() * 2, Math.cos(a) * v, d + 0.06);
      }
      if (!i) this.later.add(this.clock.game + d, f.x, y + 0.3, f.z, LIGHT_OF.frost, 0.8, 0.25, 0);
    }
  }
  /** Ветер раздул пожар: огненный виток раскрывается по кругу, языки срывает наружу. */
  private spread(e: Combo) {
    const { sp, rnd } = this,
      { x, z } = e.at,
      r = Math.max(1, e.r),
      y = groundY(this.ctx.sim.level, x, z),
      size = Math.min(77, Math.round(r * PPU * 1.35));
    sp.floor = -9;
    for (let i = 0; i < 2; i++) {
      sp.brush(WHIRL, WHITE, 0.55, size * (0.5 - 0.15 * i), size * (1 - 0.3 * i), 0);
      sp.put(x, y + 0.35 + i * 0.5, z, 0, 0.5, 0, 0.15 + i * 0.09);
    }
    sp.floor = y;
    const n = Math.ceil(14 * this.rich);
    for (let i = 0; i < n; i++) {
      // по касательной и наружу: видно, что огонь несёт ветром
      const a = (i / n) * 6.283,
        s = Math.sin(a),
        c = Math.cos(a),
        q = r * 0.45;
      sp.brush(FIRE, WHITE, 0.5, 13, 5, -2.5, 1.6, false, i % 4 > 0);
      sp.put(x + s * q, y + 0.2, z + c * q, (c + s * 0.6) * 3.4, 0.9 + rnd(), (-s + c * 0.6) * 3.4, 0.16 + rnd() * 0.08, 0.3, 0.7 + rnd() * 0.5);
    }
    sp.brush(SPARKLE, EMBER, 0.8, 3, 1, 1.5, 1);
    for (let i = Math.ceil(9 * this.rich); i > 0; i--) {
      const a = rnd() * 6.283;
      sp.put(x, y + 0.4, z, Math.cos(a) * 4, 1.5 + rnd() * 2, -Math.sin(a) * 4, 0.18);
    }
    this.later.add(this.clock.game + 0.18, x, y + 0.8, z, LIGHT_OF.flame, 1, 0.45, 0);
  }
  /** Луч расколол замёрзшие латы: светлый излом через всю фигуру, отлетают куски железа. */
  private crack(e: Combo) {
    const { sp, rnd } = this;
    for (let i = 0; i < Math.min(3, e.hits.length); i++) {
      const f = this.ctx.entities.enemy(e.hits[i]);
      if (!f) continue;
      const y = f.y + f.h * 0.5,
        size = Math.round(f.h * 24) | 1;
      sp.floor = -9;
      sp.brush(SPLIT, RAY_HOT, 0.65, size, size);
      sp.put(f.x, y, f.z, 0, 0, 0);
      sp.brush(STAR, RAY_HOT, 0.12, 15, 7);
      sp.put(f.x, y, f.z, 0, 0, 0);
      sp.floor = f.y;
      for (let j = Math.ceil(7 * this.rich); j > 0; j--) {
        const a = j * 0.9 + rnd() * 0.5,
          v = 1.6 + rnd() * 1.4,
          big = j < 4;
        sp.brush(big ? PLATE : CRUMB, IRON, 0.75, big ? 8 : 3, big ? 7 : 2, 11);
        sp.put(f.x, y, f.z, Math.sin(a) * v, 2.6 + rnd() * 1.4, Math.cos(a) * v);
      }
      if (!i) this.later.add(this.clock.game, f.x, y + 0.3, f.z, LIGHT_OF.ray, 0.7, 0.25, 0);
    }
  }
}
