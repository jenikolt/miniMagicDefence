// Дождь в грозу и круги на воде. Капли лежат в хвосте слоя частиц: ни своего вызова, ни работы процессора — всё считает шейдер по времени.
import type { Ctx } from '../core/types';
import type { Level } from '../sim/schema';
import { DROP, RIPPLE, type Sprites } from './sprites';
import { RAIN } from './colors';
/** Игровых пикселей экрана на каплю. */
const AREA = 1500;
export const DROPS = [250, 420, 700] as const,
  RIPPLES = [50, 80, 160] as const;
export class Rain {
  private pools = 0;
  private on = false;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private rnd: () => number,
  ) {}
  /** Звать после очистки слоёв. */
  level(l: Level) {
    const { sp, rnd } = this,
      q = this.ctx.quality.level;
    this.on = l.mission.modifiers.includes('storm');
    this.pools = 0;
    if (!this.on) return;
    const wet: number[] = [];
    for (let i = 0; i < l.layers.ground.length; i++) {
      const g = l.layers.ground[i];
      if (g === 2) wet.push(i, i);
      else if (g === 3 || g === 4) wet.push(i);
    }
    if (wet.length) this.pools = Math.min(RIPPLES[q], wet.length * 2);
    sp.floor = -9;
    sp.brush(RIPPLE, RAIN, 1, 15, 0, 0, 0, true);
    for (let i = 0; i < this.pools; i++) {
      const c = wet[Math.floor(rnd() * wet.length)];
      sp.tail(i, (c % l.size) + 0.5, l.layers.ground[c] === 2 ? -0.1 : 0.03, Math.floor(c / l.size) + 0.5);
    }
    sp.brush(DROP, RAIN, 1, 13, 0, 0, 0, true);
    for (let i = 0; i < DROPS[q]; i++) sp.tail(this.pools + i, 0, 0, 0);
  }
  update() {
    const { gw, gh } = this.ctx.stage;
    this.sp.pool.tail = this.on ? this.pools + Math.min(DROPS[this.ctx.quality.level], Math.round((gw * gh) / AREA)) : 0;
  }
}
