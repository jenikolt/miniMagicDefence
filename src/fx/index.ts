// Лучи и эффекты. Черновик — владелец мастер эффектов.
import * as THREE from 'three';
import type { Ctx, Fx } from '../core/types';
import type { SimEvent } from '../sim/schema';
export function createFx(ctx: Ctx): Fx {
  const root = new THREE.Group();
  ctx.stage.scene.add(root);
  const max = 64,
    geo = new THREE.BufferGeometry(),
    pos = new Float32Array(max * 6),
    beams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 2.2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), 24);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  beams.frustumCulled = false;
  root.add(beams);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3(), mid = new THREE.Vector3(), s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  return {
    ghostBeam() {},
    on(ev: readonly SimEvent[]) {
      for (const e of ev)
        if (e.e === 'shot') {
          const col = { spark: 0xb78bff, flame: 0xff8a3c, frost: 0x8fd8ff }[e.kind];
          ctx.flashes.pop(e.at.x, 1, e.at.z, col, 1.4, 0.35);
        }
    },
    update() {
      let n = 0;
      for (const c of ctx.sim.state.crystals) {
        const a = ctx.entities.crystal(c.id), b = c.tower !== null ? ctx.entities.muzzle(c.tower) : null;
        if (!a || !b) continue;
        d.subVectors(b, a);
        const L = d.length();
        q.setFromUnitVectors(Z, d.divideScalar(L));
        m.compose(mid.addVectors(a, b).multiplyScalar(0.5), q, s.set(1, 1, L));
        beams.setMatrixAt(n++, m);
      }
      beams.count = n;
      beams.instanceMatrix.needsUpdate = true;
    },
  };
}
