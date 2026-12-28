// Свет, материалы, вспышки, следы. Черновик — владелец художник.
import * as THREE from 'three';
import type { Art, Ctx } from '../core/types';
import { createMats, color } from './materials';
import { Flash } from './flashes';
export { Post } from './post';
export function createArt(ctx: Ctx): Art {
  const { scene } = ctx.stage,
    flashes = new Flash(scene, ctx.quality),
    sun = new THREE.DirectionalLight(0xffe2b8, 2.6),
    hemi = new THREE.HemisphereLight(0x8fa6d8, 0x3a3442, 1.5);
  scene.background = color('sky');
  sun.castShadow = true;
  sun.shadow.mapSize.set(ctx.quality.shadow, ctx.quality.shadow);
  sun.shadow.normalBias = 0.05;
  const c = sun.shadow.camera;
  c.left = c.bottom = -34;
  c.right = c.top = 34;
  c.near = 1;
  c.far = 120;
  sun.target.position.set(24, 0, 24);
  sun.position.set(24 - 30, 42, 24 + 12); // слева-сверху на экране, как в спрайтах
  scene.add(sun, sun.target, hemi);
  return { mats: createMats(), flashes, marks: { add() {} }, ground: new THREE.MeshLambertMaterial({ vertexColors: true }), update: dt => flashes.update(dt) };
}
