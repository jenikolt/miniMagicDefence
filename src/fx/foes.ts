// Следы особых врагов: бугор и трещины землекопа, снаряд осадного, пожиратель на луче, щит шамана, сбитый летун.
import type { Ctx } from '../core/types';
import type { SimEvent, State } from '../sim/schema';
import { groundY } from '../core/layout';
import { DUST, WARD } from './colors';
import type { Decals } from './decals';
import type { Clocks, Later } from './pool';
import type { Ribbons } from './ribbons';
import { SPARKLE, type Sprites } from './sprites';
export class FoeFx {
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private lines: Ribbons,
    private spots: Decals,
    private later: Later,
    private clock: Clocks,
    private rnd: () => number,
    private rich: number,
  ) {}
  reset() {}
  on(_e: SimEvent) {}
  update(_dt: number, game: number, s: State) {
    if (!game) return;
    // черновик ведущего: комья над землекопом и крапинки на месте выхода
    for (const e of s.enemies) {
      if (e.layer !== 'under' || this.rnd() > 0.25) continue;
      const out = e.goal && this.rnd() < 0.5,
        x = (out ? e.goal!.x + 0.5 : e.x) + (this.rnd() - 0.5) * 0.6,
        z = (out ? e.goal!.z + 0.5 : e.z) + (this.rnd() - 0.5) * 0.6,
        y = groundY(this.ctx.sim.level, x, z);
      this.sp.floor = y;
      this.sp.brush(SPARKLE, out ? WARD : DUST, 0.6, 4, 2, 9, 1);
      this.sp.put(x, y + 0.1, z, 0, 2, 0);
    }
  }
}
