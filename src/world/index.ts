// Земля, холмы, украшения. Черновик — владелец архитектор мира.
import * as THREE from 'three';
import type { Ctx, Part } from '../core/types';
import type { Level } from '../sim/schema';
import { RISE } from '../core/layout';
import { color } from '../art/materials';
import { rng } from '../core/anim';
export function createWorld(ctx: Ctx): Part {
  const root = new THREE.Group();
  ctx.stage.scene.add(root);
  const mat = ctx.art.ground;
  const level = (l: Level) => {
    root.clear();
    const P: number[] = [], K: number[] = [], C: number[] = [], N: number[] = [], n = l.size, H = l.layers.height, R = rng(l.seed),
      h = (x: number, z: number) => (x < 0 || z < 0 || x >= n || z >= n ? -2 : H[z * n + x]) * RISE,
      quad = (a: number[], b: number[], c: number[], d: number[], nr: number[], col: THREE.Color, kind: number) => {
        for (const p of [a, b, c, a, c, d]) { P.push(...p); N.push(...nr); C.push(col.r, col.g, col.b); K.push(kind); }
      };
    const g = color('grass'), gd = color('grassDark'), cl = color('cliff'), st = color('stoneDark'), dirt = color('dirt');
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const y = h(x, z), b = l.layers.build[z * n + x], t = (l.layers.ground[z * n + x] ? st : b === 2 ? dirt : g).clone().lerp(gd, R() * 0.5).multiplyScalar(1 + y * 0.12);
        quad([x, y, z], [x, y, z + 1], [x + 1, y, z + 1], [x + 1, y, z], [0, 1, 0], t, l.layers.ground[z * n + x] ? 1 : b === 2 ? 2 : 0);
        const e = h(x + 1, z), s = h(x, z + 1);
        if (e < y) quad([x + 1, y, z], [x + 1, y, z + 1], [x + 1, e, z + 1], [x + 1, e, z], [1, 0, 0], cl, 3);
        if (s < y) quad([x + 1, y, z + 1], [x, y, z + 1], [x, s, z + 1], [x + 1, s, z + 1], [0, 0, 1], cl, 3);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    geo.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    ctx.shadowsDirty();
  };
  return { level };
}
