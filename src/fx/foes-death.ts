// Гибель: чем убит (первая россыпь) и кто погиб (вторая, у каждого вида своя).
import type { Ctx } from '../core/types';
import type { SimEvent } from '../sim/schema';
import { groundY } from '../core/layout';
import { DEEP, DEEP_HOT, DUST, EMBER, FROST, FROST_HOT, GALE, IRON, MANA, MANA_DIM, MANA_HOT, RAY, RAY_HOT, SMOKE, SPARK, SPARK_HOT, STONE_DARK, WARD, type RGB } from './colors';
import { RING, type Decals } from './decals';
import { CRUMB, FEATHER, FIRE, SHARD, SMOKE as PUFF, SPARKLE, type Sprites } from './sprites';
const WHITE: RGB = [1, 1, 1],
  WING: RGB = [0.24, 0.16, 0.21],
  EARTH: RGB = [0.27, 0.17, 0.095],
  PLANK: RGB = [0.36, 0.2, 0.11],
  HAZE: RGB = [WARD[0] * 0.55, WARD[1] * 0.55, WARD[2] * 0.55],
  CLOAK: RGB = [0.13, 0.07, 0.14];
type Death = Extract<SimEvent, { e: 'death' }>;
type Burst = (n: number, x: number, y: number, z: number, v: number, up: number, delay?: number, spread?: number) => void;
export class Deaths {
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private burst: Burst,
    private take: (n: number) => number,
    private rich: number,
  ) {}
  show(e: Death) {
    if (!this.ctx.stage.sees(e.x, e.z, 1)) return;
    const { sp } = this,
      big = e.kind === 'armor' || e.kind === 'siege' ? 1.5 : e.kind === 'pack' ? 0.7 : 1,
      f = this.ctx.entities.enemy(e.enemy),
      g = groundY(this.ctx.sim.level, e.x, e.z),
      under = e.layer === 'under',
      y = under ? g + 0.25 : (f ? f.y : g) + (f ? f.h : 1) * 0.5,
      n = this.take(Math.ceil(9 * big * this.rich));
    if (!n) return;
    sp.floor = g;
    // рассыпается там, где его видели, а не там, где его числили правила
    const at = f && !under ? f : e;
    this.how(e, at.x, at.z, n, y, big);
    this.who(e, at.x, at.z, y, g, under);
  }
  private how(e: Death, x: number, z: number, n: number, y: number, big: number) {
    const { sp, burst } = this;
    switch (e.by) {
      case 'spark':
        sp.brush(SPARKLE, SPARK, 0.55, 3, 1, 8, 2);
        burst(n, x, y, z, 3.4, 3);
        sp.brush(SPARKLE, SPARK_HOT, 0.3, 2, 1, 0, 4);
        burst(n >> 1, x, y, z, 4, 1);
        break;
      case 'flame':
      case 'meteor':
        sp.brush(SPARKLE, EMBER, 0.95, 2, 1, -1.5, 2);
        burst(n, x, y, z, 1.6, 1.6);
        sp.brush(FIRE, WHITE, 0.45, 8 * big, 4, -2);
        burst(Math.min(3, n >> 1), x, y - 0.2, z, 0.5, 0.7, 0, 0.15);
        break;
      case 'gale':
        sp.brush(PUFF, DUST, 0.7, 6, 12, -0.6, 2);
        burst(n >> 1, x, y - 0.2, z, 2.6, 1.2);
        sp.brush(SPARKLE, GALE, 0.6, 2, 1, 1, 2.5);
        burst(n >> 1, x, y, z, 4.2, 1.4);
        break;
      case 'ray':
        // выжжен: пепел вверх, края ещё светятся
        sp.brush(SPARKLE, RAY_HOT, 0.4, 2, 1, -1, 3);
        burst(n >> 1, x, y, z, 1.6, 1);
        sp.brush(SPARKLE, RAY, 0.9, 2, 1, -2.4, 1.5);
        burst(n >> 1, x, y, z, 0.6, 1.4, 0, 0.2);
        sp.brush(PUFF, SMOKE, 0.9, 5, 9, -1.4, 1);
        burst(2, x, y, z, 0.3, 0.8, 0.05, 0.1);
        break;
      case 'depth':
      case 'quake':
        sp.brush(CRUMB, STONE_DARK, 0.8, 4, 2, 10);
        burst(n, x, y - 0.2, z, 2, 3.8);
        sp.brush(SPARKLE, e.by === 'depth' ? DEEP_HOT : DEEP, 0.5, 2, 1, 6, 1);
        burst(n >> 1, x, y, z, 1.6, 3);
        break;
      default:
        sp.brush(SHARD, FROST, 0.65, 7, 4, 9);
        burst(n, x, y, z, 2.2, 2.6);
        sp.brush(SPARKLE, FROST_HOT, 0.6, 2, 1, 1, 2);
        burst(n >> 1, x, y, z, 1.4, 1);
    }
  }
  private who(e: Death, x: number, z: number, y: number, g: number, under: boolean) {
    const { sp, burst, rich } = this,
      many = (n: number) => Math.ceil(n * rich);
    switch (e.kind) {
      case 'armor':
        sp.brush(CRUMB, IRON, 0.8, 3, 2, 10);
        burst(many(5), x, y, z, 1.8, 3);
        break;
      case 'flyer':
        // перья ещё долго качаются в воздухе, тело падает само; внизу пыль
        sp.brush(FEATHER, WING, 2, 8, 8, 1.1, 1.6);
        burst(many(7), x, y, z, 2.2, 1.6, 0, 0.2);
        sp.brush(PUFF, DUST, 0.6, 6, 12, -0.3, 2.5);
        burst(many(4), x, g + 0.1, z, 1.6, 0.3, y > g + 1 ? 0.5 : 0.1, 0.2);
        break;
      case 'digger':
        // под землёй: бугор взрывается изнутри и оседает
        sp.brush(CRUMB, EARTH, 0.9, 4, 3, 10);
        burst(many(under ? 14 : 7), x, g + 0.2, z, 1.9, under ? 4.4 : 3, 0, 0.2);
        sp.brush(SPARKLE, EMBER, 0.7, 3, 1, 6, 1);
        burst(many(4), x, y, z, 1.4, 3.6);
        if (under) {
          sp.brush(PUFF, DUST, 0.8, 8, 14, -0.4, 2.4);
          burst(many(5), x, g + 0.1, z, 1.7, 0.5, 0, 0.2);
        }
        break;
      case 'siege':
        // машина разваливается: доски, железо, туча пыли
        sp.brush(SHARD, PLANK, 1.1, 10, 7, 9);
        burst(many(10), x, y, z, 2.6, 4, 0, 0.3);
        sp.brush(CRUMB, IRON, 0.9, 3, 2, 10);
        burst(many(5), x, y, z, 2.2, 3.2);
        sp.brush(PUFF, DUST, 1.1, 11, 20, -0.5, 2);
        burst(many(7), x, g + 0.2, z, 1.8, 0.7, 0.04, 0.3);
        this.spots.put(RING, x, g, z, 0.4, 1.4, EARTH, 0.4);
        break;
      case 'leech':
        // пузырь лопнул: мана брызжет и растекается
        sp.brush(SPARKLE, MANA_HOT, 0.8, 4, 1, 9, 0.6);
        burst(many(12), x, y + 0.2, z, 2.4, 4.2);
        sp.brush(SPARKLE, MANA, 1.2, 2, 1, -1.4, 1.4);
        burst(many(6), x, y, z, 0.8, 1.2, 0.1, 0.2);
        this.spots.put(RING, x, g, z, 0.5, 1.2, MANA_DIM, 0.4);
        break;
      case 'shaman':
        // плащ опадает клубами, кольцо посоха раскалывается
        sp.brush(PUFF, CLOAK, 1.1, 8, 15, -0.9, 1.6);
        burst(many(6), x, y - 0.1, z, 0.9, 0.9, 0, 0.15);
        sp.brush(SHARD, WARD, 0.8, 7, 4, 7, 0.6);
        burst(many(9), x, y + 0.7, z, 2.4, 2.8);
        this.spots.put(RING, x, g, z, 0.6, 1.4, HAZE, 0.4);
    }
  }
}
