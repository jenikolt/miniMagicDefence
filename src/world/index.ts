// Земля, холмы, край карты, украшения, туман. Описание — docs/WORLD.md.
import * as THREE from 'three';
import type { Ctx, Level, Part } from '../core/types';
import { Land } from './land';
import { buildTerrain } from './terrain';
import { Decor } from './decor';
import { Mist } from './mist';
export function createWorld(ctx: Ctx): Part {
  const root = new THREE.Group(),
    flat = new THREE.Mesh(new THREE.BufferGeometry(), ctx.art.ground),
    hills = new THREE.Mesh(new THREE.BufferGeometry(), ctx.art.ground),
    decor = new Decor(ctx),
    mist = new Mist(ctx);
  flat.name = 'flat';
  hills.name = 'hills';
  flat.receiveShadow = hills.receiveShadow = hills.castShadow = true;
  root.add(flat, hills, decor.root, mist.trees, mist.mesh, mist.motes);
  ctx.stage.scene.add(root);
  return {
    level(level: Level) {
      const land = new Land(level);
      flat.geometry.dispose();
      hills.geometry.dispose();
      const t = buildTerrain(land);
      flat.geometry = t.flat;
      hills.geometry = t.hills;
      decor.build(land);
      mist.build(land, decor.fires, decor.nooks);
      ctx.shadowsDirty();
    },
    on(events) {
      for (const e of events)
        if (e.e === 'built') {
          const { towers, relays } = ctx.sim.state,
            t = towers.find(t => t.id === e.tower) ?? relays.find(t => t.id === e.tower);
          if (t) decor.free(t.cell);
        }
    },
    update: (dt, time) => mist.update(dt, time),
  };
}
