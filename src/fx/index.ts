// Лучи и эффекты. Четыре слоя, четыре вызова отрисовки: пятна (4), линии (5 и 6), частицы (7).
import type { Ctx, Fx } from '../core/types';
import { rng } from '../core/anim';
import { Attacks, FIRES } from './attacks';
import { Beams } from './beams';
import { LIGHT } from './colors';
import { Decals } from './decals';
import { Later, shared, type Clocks } from './pool';
import { Ribbons } from './ribbons';
import { Scenes } from './scenes';
import { Sprites } from './sprites';
/** Мест на кадр: венцы двух лучей и призрак. */
const HALOS = 12;
export function createFx(ctx: Ctx): Fx {
  const { scene } = ctx.stage,
    q = ctx.quality,
    clock: Clocks = { game: 0, scene: 0 },
    rnd = rng(11),
    rich = [0.45, 0.65, 1][q.level],
    sp = new Sprites(scene, HALOS, q.particles, clock, rnd),
    // 8 кристаллов по две линии, призрак, столб
    lines = new Ribbons(scene, 18, q.level === 2 ? 110 : 70, clock),
    spots = new Decals(scene, FIRES, 40, clock, rnd),
    later = new Later((a, o) => ctx.flashes.pop(a[o + 1], a[o + 2], a[o + 3], LIGHT[a[o + 4]], ctx.settings.calm ? a[o + 5] * 0.4 : a[o + 5], a[o + 6])),
    beams = new Beams(ctx, lines, sp),
    attacks = new Attacks(ctx, sp, lines, spots, later, clock, rnd, rich),
    scenes = new Scenes(ctx, sp, lines, spots, beams, clock, rnd, rich),
    pools = [sp.pool, lines.pool, spots.pool];
  return {
    level(l) {
      clock.game = clock.scene = 0;
      for (const p of pools) p.clear();
      later.clear();
      spots.level(l);
      beams.reset();
      attacks.reset();
      scenes.reset();
    },
    ghostBeam: path => beams.show(path?.[0] ?? null, path?.at(-1)), // черновик: без ломаной и без «закрыто»
    on(events) {
      for (const e of events)
        switch (e.e) {
          case 'shot':
            attacks.shot(e);
            break;
          case 'death':
            scenes.death(e);
            break;
          case 'strike':
            scenes.strike(e);
            break;
          case 'built':
            scenes.built(e.tower);
            break;
          case 'upgraded':
            scenes.upgraded(e.tower);
            break;
          case 'gone':
            scenes.gone(e);
            break;
          case 'source':
            scenes.source();
            break;
          case 'crystal':
            scenes.gem(e.crystal);
            break;
          case 'fall':
            scenes.start();
        }
    },
    update(dt, time, game) {
      clock.game += game;
      clock.scene += dt;
      shared.clock.value.set(clock.game, clock.scene);
      shared.res.value.set(ctx.stage.gw, ctx.stage.gh);
      shared.calm.value = ctx.settings.calm ? 1 : 0;
      shared.cap.value = ctx.settings.calm ? 1.15 : 1.9;
      for (const p of pools) p.begin();
      later.run(clock.game);
      beams.update(dt, time, game, ctx.sim.state);
      attacks.update(game, ctx.sim.state);
      scenes.update(dt, game);
      for (const p of pools) p.flush(clock);
    },
  };
}
