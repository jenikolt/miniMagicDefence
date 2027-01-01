// Лучи и эффекты. Слои и порядок рисования (2.2–7) — таблица в docs/FX.md.
import type { Ctx, Fx } from '../core/types';
import { rng } from '../core/anim';
import { Attacks, FIRES } from './attacks';
import { Beams } from './beams';
import { FoeFx } from './foes';
import { SPEARS } from './foes-lob';
import { Ghost } from './ghost';
import { FAST_HALOS, FAST_LINES, Magic } from './magic';
import { NODES, Prisms } from './prisms';
import { DROPS, RIPPLES, Rain } from './rain';
import { Wire } from './wire';
import { LIGHT } from './colors';
import { Decals } from './decals';
import { Later, shared, type Clocks } from './pool';
import { Ribbons } from './ribbons';
import { Aloft } from './roam';
import { Scenes } from './scenes';
import { Sprites } from './sprites';
/** Мест на кадр: венцы двух лучей, узлы призм, призрак. */
const HALOS = 12 + NODES + 8 + FAST_HALOS,
  // 8 кристаллов: ломаная и пунктир будущей дороги; по три раздачи на призму; призрак, столб
  LINES = 8 * 6 + NODES * 3 + 8 + FAST_LINES + SPEARS;
export function createFx(ctx: Ctx): Fx {
  const { scene } = ctx.stage,
    q = ctx.quality,
    clock: Clocks = { game: 0, scene: 0 },
    rnd = rng(11),
    rich = [0.45, 0.65, 1][q.level],
    sp = new Sprites(scene, HALOS, q.particles, clock, rnd, DROPS[q.level] + RIPPLES[q.level]),
    lines = new Ribbons(scene, LINES, q.level === 2 ? 110 : 70, clock),
    spots = new Decals(scene, FIRES, 40, clock, rnd),
    later = new Later((a, o) => ctx.flashes.pop(a[o + 1], a[o + 2], a[o + 3], LIGHT[a[o + 4]], ctx.settings.calm ? a[o + 5] * 0.4 : a[o + 5], a[o + 6])),
    wire = new Wire(lines),
    beams = new Beams(ctx, wire, sp),
    prisms = new Prisms(ctx, wire, sp, beams),
    ghost = new Ghost(ctx, wire, sp, rnd),
    rain = new Rain(ctx, sp, rnd),
    attacks = new Attacks(ctx, sp, lines, spots, later, clock, rnd, rich),
    scenes = new Scenes(ctx, sp, lines, spots, beams, clock, rnd, rich),
    magic = new Magic(ctx, sp, lines, spots, later, clock, rnd, rich),
    foeFx = new FoeFx(ctx, sp, lines, spots, later, clock, rnd, rich, beams),
    aloft = new Aloft(ctx, sp, spots, rnd),
    pools = [sp.pool, lines.pool, spots.pool];
  return {
    level(l) {
      clock.game = clock.scene = 0;
      for (const p of pools) p.clear();
      later.clear();
      spots.level(l);
      rain.level(l);
      ghost.show(null);
      ghost.crest(null);
      beams.reset();
      prisms.reset();
      attacks.reset();
      scenes.reset();
      magic.reset();
      foeFx.reset();
      aloft.reset();
    },
    ghostBeam: (path, ok) => ghost.show(path, ok),
    ghostCrest: cell => ghost.crest(cell),
    on(events) {
      for (const e of events) {
        if (e.e === 'aimed' || e.e === 'built' || e.e === 'gone') prisms.replan();
        magic.on(e);
        foeFx.on(e);
        aloft.on(e);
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
            scenes.built(e.tower, e.kind);
            break;
          case 'upgraded':
            scenes.upgraded(e.tower);
            break;
          case 'gone':
            if (e.kind === 'relay') {
              beams.broken(e.tower);
              prisms.gone(e.tower, e.cell);
            }
            scenes.gone(e);
            break;
          case 'cut':
            beams.cut(e.crystal);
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
      prisms.update(dt, time, game, ctx.sim.state);
      ghost.update(dt, time);
      rain.update();
      attacks.update(game, ctx.sim.state);
      scenes.update(dt, game);
      magic.update(dt, game, ctx.sim.state);
      foeFx.update(dt, game, ctx.sim.state);
      aloft.update(game, dt);
      for (const p of pools) p.flush(clock);
    },
  };
}
