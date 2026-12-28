// Замок, кристаллы, башни: модели на своих местах, рост, поломка, свечение по мане.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { TOWER_TOP, crystalSpot, groundY } from '../core/layout';
import { damp, ease, tween } from '../core/anim';
import type { MatName } from '../core/types';
interface Shown {
  g: THREE.Group;
  gem: THREE.Object3D | null;
  glow: { value: number };
  material: THREE.Material;
  k: number;
  top: THREE.Vector3;
}
export class Builds {
  private root = new THREE.Group();
  private castle: THREE.Group | null = null;
  private source: THREE.Object3D | null = null;
  private towers = new Map<number, Shown>();
  private crystals = new Map<number, Shown>();
  constructor(private ctx: Ctx) {
    ctx.stage.scene.add(this.root);
  }
  private show(name: string, mat: MatName, top: THREE.Vector3): Shown {
    const g = this.ctx.assets.model(name),
      gem = g.getObjectByName('gem') ?? null,
      { material, glow } = this.ctx.mats.glowing(mat);
    gem?.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === mat) m.material = material;
    });
    this.root.add(g);
    return { g, gem, glow, material, k: 1, top };
  }
  clear() {
    for (const s of [...this.towers.values(), ...this.crystals.values()]) s.material.dispose();
    this.root.clear();
    this.towers.clear();
    this.crystals.clear();
    const { level } = this.ctx.sim,
      c = level.castle;
    this.castle = this.ctx.assets.model('castle');
    this.castle.position.set(c.x + 0.5, groundY(level, c.x + 0.5, c.z + 0.5), c.z + 0.5);
    this.source = this.castle.getObjectByName('source') ?? null;
    this.root.add(this.castle);
    this.sync(false);
    this.ctx.shadowsDirty();
  }
  /** Привести модели к состоянию правил. */
  sync(anim = true) {
    const { state, level } = this.ctx.sim,
      c = this.castle!.position;
    for (const k of state.crystals) {
      if (this.crystals.has(k.id)) continue;
      const p = crystalSpot(k.id),
        s = this.show('crystal', 'mana', new THREE.Vector3(c.x + p.x, c.y + p.y + 0.45, c.z + p.z));
      s.g.position.set(c.x + p.x, c.y + p.y, c.z + p.z);
      this.crystals.set(k.id, s);
    }
    for (const t of state.towers) {
      let s = this.towers.get(t.id);
      if (!s) {
        const x = t.cell.x + 0.5,
          z = t.cell.z + 0.5,
          y = groundY(level, x, z);
        s = this.show('tower_' + t.kind, t.kind, new THREE.Vector3(x, y + TOWER_TOP[t.kind], z));
        s.g.position.set(x, y, z);
        this.towers.set(t.id, s);
        if (anim) {
          const g = s.g;
          tween(0.45, k => {
            g.scale.set(1.25 - 0.25 * k, Math.max(0.02, k), 1.25 - 0.25 * k);
            this.ctx.shadowsDirty();
          }, ease.back);
        }
      }
      for (const lv of [2, 3]) {
        const o = s.g.getObjectByName('lv' + lv);
        if (o) o.visible = t.level >= lv;
      }
    }
    for (const [id, s] of this.towers)
      if (!state.towers.some(t => t.id === id)) {
        this.towers.delete(id);
        const g = s.g;
        tween(anim ? 0.4 : 0.01, k => {
          g.scale.set(1 + k * 0.2, 1 - k * 0.98, 1 + k * 0.2);
          this.ctx.shadowsDirty();
        }, ease.in).then(() => {
          this.root.remove(g);
          s.material.dispose();
        });
      }
  }
  muzzle(id: number) {
    return this.towers.get(id)?.top ?? null;
  }
  crystal(id: number) {
    return this.crystals.get(id)?.top ?? null;
  }
  update(dt: number, time: number) {
    const { state } = this.ctx.sim;
    if (this.source) {
      this.source.rotation.y = time * 0.6;
      this.source.position.y += (3.3 + Math.sin(time * 1.4) * 0.08 - this.source.position.y) * 0.2;
    }
    for (const c of state.crystals) {
      const s = this.crystals.get(c.id);
      if (!s) continue;
      s.k = damp(s.k, c.tower === null ? 0.35 : 0.8 + c.flow * 0.12, 6, dt);
      s.glow.value = s.k;
      if (s.gem) s.gem.rotation.y = time * (c.tower === null ? 0.4 : 1.8);
    }
    for (const t of state.towers) {
      const s = this.towers.get(t.id);
      if (!s) continue;
      const low = t.mana < t.maxMana * 0.2;
      s.k = damp(s.k, t.hungry || low ? 0.12 + 0.2 * +(Math.sin(time * 9) > 0.3) : 1 + t.boost * 0.9, 10, dt);
      s.glow.value = s.k;
      if (s.gem) s.gem.rotation.y = time * (0.5 + t.boost * 2);
    }
  }
}
