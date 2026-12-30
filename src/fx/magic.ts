// Заклинания замка: метеор, дрожь земли, купол, прилив. Купола и метеоры читаются из State — верны на паузе и после загрузки.
import type { Ctx } from '../core/types';
import type { SimEvent, State } from '../sim/schema';
import { groundY } from '../core/layout';
import { DEEP, FROST, MANA } from './colors';
import { RING, type Decals } from './decals';
import type { Clocks, Later } from './pool';
import type { Ribbons } from './ribbons';
import { STAR, type Sprites } from './sprites';
export class Magic {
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
  on(e: SimEvent) {
    // черновик ведущего: звезда на месте заклинания
    if (e.e !== 'cast' && e.e !== 'impact') return;
    const y = groundY(this.ctx.sim.level, e.at.x, e.at.z);
    this.sp.brush(STAR, e.e === 'impact' ? DEEP : e.spell === 'dome' ? FROST : MANA, 0.4, 21, 9);
    this.sp.put(e.at.x, y + 0.5, e.at.z, 0, 0, 0);
  }
  update(_dt: number, _game: number, _s: State) {}
}
