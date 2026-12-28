import type { Ctx, Entities } from '../core/types';
import { Foes } from './foes';
import { Builds } from './builds';
import { Bars } from './bars';
export function createEntities(ctx: Ctx): Entities {
  const foes = new Foes(ctx),
    builds = new Builds(ctx),
    bars = new Bars(ctx);
  return {
    level() {
      foes.clear();
      builds.clear();
    },
    on(events, stepped) {
      if (stepped) foes.step();
      let built = false;
      for (const e of events)
        if (e.e === 'death') foes.die(e.enemy);
        else if (e.e === 'fall') builds.fall();
        else if (e.e === 'strike') foes.strike(e.enemy);
        else if (e.e === 'hurt') e.by !== 'flame' && foes.hurt(e.enemy);
        else if (e.e === 'built' || e.e === 'gone' || e.e === 'upgraded' || e.e === 'crystal') built = true;
      if (built) builds.sync();
    },
    update(dt, time, game) {
      foes.update(dt, game);
      builds.update(dt, time);
      bars.update(foes, time);
    },
    muzzle: id => builds.muzzle(id),
    crystal: id => builds.crystal(id),
    enemy: id => foes.get(id),
  };
}
