// Жизнь призмы: постройка, продажа, гибель. Её почерк — три цвета магии сразу, у башен цвет всегда один.
import type { Ctx } from '../core/types';
import type { Cell } from '../sim/schema';
import { RELAY_TOP, groundY } from '../core/layout';
import { DUST, EMBER, FROST, FROST_HOT, MANA, MANA_HOT, SPARK, STONE, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { CRUMB, SHARD, SMOKE as PUFF, SPARKLE, STAR, type Sprites } from './sprites';
const THREE_TINTS: readonly RGB[] = [SPARK, EMBER, FROST],
  LAMP = 0x4fe3d0;
export class Glass {
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private burst: (n: number, x: number, y: number, z: number, v: number, up: number, delay?: number, spread?: number) => void,
    private lamp: (k: number) => number,
    private rich: number,
  ) {}
  private n(k: number) {
    return Math.ceil(k * this.rich);
  }
  /** Радуга из вершины: по пучку каждого цвета. */
  private fan(n: number, x: number, y: number, z: number, v: number, delay: number, scene: boolean) {
    for (const c of THREE_TINTS) {
      this.sp.brush(SPARKLE, c, 0.75, 3, 1, 4, 1.5, scene);
      this.burst(this.n(n), x, y, z, v, 2.2, delay);
    }
  }
  built(cell: Cell) {
    const { sp } = this,
      x = cell.x + 0.5,
      z = cell.z + 0.5,
      y = groundY(this.ctx.sim.level, x, z),
      top = y + RELAY_TOP,
      up = 0.36;
    sp.floor = y;
    sp.brush(PUFF, DUST, 0.55, 5, 9, -0.3, 3, true);
    this.burst(this.n(6), x, y + 0.1, z, 1.6, 0.3, 0, 0.25);
    // свет взбегает по мачте и раскрывается в оправе
    sp.brush(SPARKLE, MANA_HOT, 0.4, 2, 1, 0, 0, true);
    for (let i = 0; i < 9; i++) sp.put(x, y + (i / 9) * RELAY_TOP, z, 0, 0.4, 0, (i / 9) * up);
    sp.brush(STAR, MANA_HOT, 0.26, 25, 7, 0, 0, true);
    sp.put(x, top, z, 0, 0, 0, up);
    this.fan(5, x, top, z, 2.2, up, true);
    this.spots.put(RING, x, y, z, 0.3, 1.1, MANA, 0.5, up, true);
    this.ctx.flashes.pop(x, top + 0.2, z, LAMP, this.lamp(1), 0.6);
  }
  gone(cell: Cell, sold: boolean) {
    const { sp } = this,
      x = cell.x + 0.5,
      z = cell.z + 0.5,
      y = groundY(this.ctx.sim.level, x, z),
      top = y + RELAY_TOP;
    sp.floor = y;
    if (sold) {
      // свет уходит вверх, мачта складывается без осколков
      sp.brush(STAR, MANA_HOT, 0.2, 17, 5, 0, 0, true);
      sp.put(x, top, z, 0, 0, 0);
      for (const c of THREE_TINTS) {
        sp.brush(SPARKLE, c, 0.9, 2, 1, -2.4, 1, true);
        this.burst(this.n(5), x, top - 0.3, z, 0.6, 1.5, 0, 0.12);
      }
      sp.brush(PUFF, DUST, 0.5, 5, 9, -0.3, 3, true);
      this.burst(this.n(4), x, y + 0.1, z, 1.2, 0.3, 0.2, 0.2);
      return;
    }
    // стекло лопается: осколки летят веером и звенят по земле
    sp.brush(STAR, MANA_HOT, 0.2, 31, 9);
    sp.put(x, top, z, 0, 0, 0);
    sp.brush(SHARD, FROST_HOT, 0.95, 9, 6, 9);
    this.burst(this.n(9), x, top, z, 3, 3);
    sp.brush(SHARD, MANA, 1.1, 7, 4, 9);
    this.burst(this.n(12), x, top, z, 2.2, 3.6);
    this.fan(6, x, top, z, 3.4, 0, false);
    sp.brush(CRUMB, STONE, 0.8, 3, 2, 10);
    this.burst(this.n(7), x, y + 0.4, z, 1.8, 2.6, 0.05, 0.2);
    sp.brush(PUFF, DUST, 0.9, 7, 14, -0.7, 2);
    this.burst(this.n(5), x, y + 0.2, z, 1.2, 0.6, 0.08, 0.2);
    this.spots.put(RING, x, y, z, 0.3, 1.9, MANA_HOT, 0.4);
    this.ctx.flashes.pop(x, top, z, LAMP, this.lamp(2), 0.5);
    this.ctx.marks.add('crack', x, z, 0.7, 0.7);
    this.ctx.stage.shake(0.3);
  }
}
