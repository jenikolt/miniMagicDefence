import type { Ctx, Entities } from '../core/types';
import { Foes } from './foes';
import { Builds } from './builds';
import { Bars } from './bars';
import { Roofs } from './roofs';
export function createEntities(ctx: Ctx): Entities {
  const roofs = new Roofs(ctx),
    foes = new Foes(ctx, roofs),
    builds = new Builds(ctx, roofs),
    bars = new Bars(ctx, id => builds.headroom(id));
  return {
    level() {
      // сначала постройки: летуны держатся над крышами
      builds.clear();
      foes.clear();
    },
    on(events, stepped) {
      if (stepped) foes.step();
      let built = false;
      for (const e of events)
        if (e.e === 'death') foes.die(e.enemy);
        else if (e.e === 'fall') builds.fall();
        else if (e.e === 'strike') foes.strike(e.enemy);
        else if (e.e === 'drown') foes.die(e.enemy);
        else if (e.e === 'shield') foes.shield(e.enemy);
        else if (e.e === 'shot') e.kind === 'gale' && builds.shot(e.tower);
        else if (e.e === 'hurt') e.by !== 'flame' && foes.hurt(e.enemy);
        else if (e.e === 'built' || e.e === 'gone' || e.e === 'upgraded' || e.e === 'crystal' || e.e === 'rise') built = true;
      if (built) builds.sync();
    },
    update(dt, time, game) {
      foes.update(dt, game);
      builds.update(dt, time, game);
      bars.update(foes, dt, time);
    },
    muzzle: id => builds.muzzle(id),
    crystal: id => builds.crystal(id),
    castle: () => builds.castlePos(),
    enemy: id => foes.get(id),
  };
}
