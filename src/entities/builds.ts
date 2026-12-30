// Замок, кристаллы, башни: модели на своих местах, рост, поломка, свечение по мане.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx } from '../core/types';
import { RELAY_TOP, TOWER_TOP, crystalSpot, groundY } from '../core/layout';
import { clamp, damp, ease, tween } from '../core/anim';
import type { MatName } from '../core/types';
import type { Relay, Tower } from '../sim/schema';
import type { Roofs } from './roofs';
/** На сколько падает молот Глубины. */
const DROP = 0.7;
const V = new THREE.Vector3();
const turn = (d: number) => d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
interface Shown {
  g: THREE.Group;
  gem: THREE.Object3D | null;
  glow: { value: number };
  material: THREE.Material;
  k: number;
  /** Растёт: пока не в общей сетке. */
  busy: boolean;
  top: THREE.Vector3;
  /** Высота подвижной части в покое; её поворот, наклон, скорость или ход. */
  rest: number;
  yaw: number;
  tilt: number;
  spin: number;
}
export class Builds {
  private root = new THREE.Group();
  private castle: THREE.Group | null = null;
  private source: THREE.Object3D | null = null;
  private towers = new Map<number, Shown>();
  private crystals = new Map<number, Shown>();
  /** Неподвижные части замка и башен, склеенные по материалам. */
  private solid = new THREE.Group();
  /** Корпуса подвижных частей: прожекторы, рамы парусов, молоты. Одна сетка на материал, вершины едут за узлами здесь, а не в шейдере:
   * повторам (InstancedMesh) нужен второй тяжёлый шейдер, и его сборка останавливала бой на 8 секунд. Проверка — qa/freeze.mjs. */
  private rigs: { geo: THREE.BufferGeometry; parts: { o: THREE.Object3D; geo: THREE.BufferGeometry; from: number; was: THREE.Matrix4 }[] }[] = [];
  /** Секунд с падения замка; −1 — стоит. */
  private fallen = -1;
  private lamp = 0;
  fall() {
    this.fallen = 0;
  }
  constructor(
    private ctx: Ctx,
    private roofs: Roofs,
  ) {
    ctx.stage.scene.add(this.root);
  }
  /** Выстрел Вихря раскручивает лопасти. Молот и линза читают State сами. */
  shot(id: number) {
    const s = this.towers.get(id);
    if (s) s.spin = 19;
  }
  private show(name: string, mat: MatName, top: THREE.Vector3): Shown {
    const g = this.ctx.assets.model(name),
      gem = g.getObjectByName('gem') ?? null,
      { material, glow } = this.ctx.mats.glowing(mat);
    // светится всё, что из магии: и камень, и добавки уровней
    g.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === mat) m.material = material;
    });
    this.root.add(g);
    return { g, gem, glow, material, k: 1, busy: false, top, rest: gem?.position.y ?? 0, yaw: 0.6, tilt: 0, spin: 0 };
  }
  clear() {
    const w = this.ctx.mats.get('window') as THREE.MeshLambertMaterial;
    this.lamp ||= w.emissiveIntensity;
    w.emissiveIntensity = this.lamp;
    this.fallen = -1;
    for (const s of [...this.towers.values(), ...this.crystals.values()]) s.material.dispose();
    this.dropSolid();
    this.root.clear();
    this.root.add(this.solid);
    this.towers.clear();
    this.crystals.clear();
    const { level } = this.ctx.sim,
      c = level.castle;
    this.castle = this.ctx.assets.model('castle');
    this.castle.position.set(c.x + 0.5, groundY(level, c.x + 0.5, c.z + 0.5), c.z + 0.5);
    this.source = this.castle.getObjectByName('source') ?? null;
    this.root.add(this.castle);
    this.roofs.measure(this.castle, this.source);
    this.sync(false);
    this.ctx.shadowsDirty();
  }
  private dropSolid() {
    for (const m of this.solid.children) (m as THREE.Mesh).geometry.dispose();
    this.solid.clear();
    this.rigs = [];
  }
  /** Собрать неподвижное заново: десятки башен — один вызов на материал. */
  private weld() {
    this.dropSolid();
    this.root.updateMatrixWorld(true);
    const by = new Map<THREE.Material, THREE.BufferGeometry[]>(),
      take = (g: THREE.Object3D, own: THREE.Material | null, moving: (THREE.Object3D | null)[]) => {
        const walk = (o: THREE.Object3D) => {
          if (moving.includes(o) || !o.visible) return;
          const m = o as THREE.Mesh;
          if (m.isMesh && m.material !== own) {
            const mat = m.material as THREE.Material,
              geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
            by.set(mat, [...(by.get(mat) ?? []), geo]);
            m.layers.disable(0);
          }
          o.children.forEach(walk);
        };
        walk(g);
      };
    if (this.castle) take(this.castle, null, [this.source]);
    for (const s of this.towers.values()) if (!s.busy) take(s.g, s.material, [s.gem]);
    for (const [mat, list] of by) {
      const geo = mergeGeometries(list);
      list.forEach(g => g.dispose());
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      this.solid.add(m);
    }
    const same = new Map<THREE.Material, THREE.Mesh[]>();
    for (const s of this.towers.values())
      if (!s.busy && s.gem)
        s.gem.traverse(o => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || m.material === s.material) return;
          m.layers.disable(0);
          const mat = m.material as THREE.Material,
            l = same.get(mat);
          if (l) l.push(m);
          else same.set(mat, [m]);
        });
    for (const [mat, list] of same) {
      const geo = mergeGeometries(list.map(m => m.geometry));
      if (!geo) continue;
      (geo.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
      (geo.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.solid.add(mesh);
      let from = 0;
      const parts = list.map(o => {
        const p = { o, geo: o.geometry, from, was: new THREE.Matrix4().makeScale(0, 0, 0) };
        from += o.geometry.attributes.position.count;
        return p;
      });
      this.rigs.push({ geo, parts });
    }
    this.ride();
    this.ctx.shadowsDirty();
  }
  /** Корпуса едут за своими узлами. */
  private ride() {
    for (const { geo, parts } of this.rigs) {
      const pos = geo.attributes.position as THREE.BufferAttribute,
        nor = geo.attributes.normal as THREE.BufferAttribute;
      for (const p of parts) {
        p.o.updateWorldMatrix(true, false);
        const m = p.o.matrixWorld;
        // стоит на месте — вершины уже там
        if (p.was.equals(m)) continue;
        p.was.copy(m);
        const { position, normal } = p.geo.attributes;
        for (let i = 0; i < position.count; i++) {
          V.fromBufferAttribute(position, i).applyMatrix4(m);
          pos.setXYZ(p.from + i, V.x, V.y, V.z);
          V.fromBufferAttribute(normal, i).transformDirection(m);
          nor.setXYZ(p.from + i, V.x, V.y, V.z);
        }
        pos.needsUpdate = nor.needsUpdate = true;
      }
    }
  }
  /** Вернуть башне собственные сетки: перед падением. */
  private loose(s: Shown) {
    s.busy = true;
    s.g.traverse(o => o.layers.enable(0));
  }
  /** Привести модели к состоянию правил. */
  sync(anim = true) {
    const { state, level } = this.ctx.sim,
      c = this.castle!.position;
    this.roofs.sync();
    for (const k of state.crystals) {
      if (this.crystals.has(k.id)) continue;
      const p = crystalSpot(k.id),
        s = this.show('crystal', 'mana', new THREE.Vector3(c.x + p.x, c.y + p.y + 0.45, c.z + p.z));
      s.g.position.set(c.x + p.x, c.y + p.y, c.z + p.z);
      this.crystals.set(k.id, s);
    }
    for (const t of [...state.towers, ...state.relays] as (Tower | Relay)[]) {
      const kind = 'kind' in t ? t.kind : null;
      let s = this.towers.get(t.id);
      if (!s) {
        const x = t.cell.x + 0.5,
          z = t.cell.z + 0.5,
          y = groundY(level, x, z);
        s = this.show(kind ? 'tower_' + kind : 'relay', kind ?? 'mana', new THREE.Vector3(x, y + (kind ? TOWER_TOP[kind] : RELAY_TOP), z));
        s.g.position.set(x, y, z);
        this.towers.set(t.id, s);
        if (anim) {
          const g = s.g,
            it = s;
          it.busy = true;
          tween(0.45, k => {
            g.scale.set(1.25 - 0.25 * k, Math.max(0.02, k), 1.25 - 0.25 * k);
            this.ctx.shadowsDirty();
          }, ease.back).then(() => {
            it.busy = false;
            if (this.towers.get(t.id) === it) this.weld();
          });
        }
      }
      for (const lv of [2, 3]) {
        const o = s.g.getObjectByName('lv' + lv);
        if (o) o.visible = 'level' in t && t.level >= lv;
      }
    }
    for (const [id, s] of this.towers)
      if (!state.towers.some(t => t.id === id) && !state.relays.some(t => t.id === id)) {
        this.towers.delete(id);
        const g = s.g;
        this.loose(s);
        tween(anim ? 0.4 : 0.01, k => {
          g.scale.set(1 + k * 0.2, 1 - k * 0.98, 1 + k * 0.2);
          this.ctx.shadowsDirty();
        }, ease.in).then(() => {
          this.root.remove(g);
          s.material.dispose();
        });
      }
    this.weld();
  }
  muzzle(id: number) {
    return this.towers.get(id)?.top ?? null;
  }
  crystal(id: number) {
    return this.crystals.get(id)?.top ?? null;
  }
  update(dt: number, time: number, game: number) {
    const { state } = this.ctx.sim;
    if (this.fallen >= 0) {
      // часы те же, что в src/fx/scenes.ts: лучи гаснут по одному, на 2.1 с источник вырывается вверх
      this.fallen += dt;
      (this.ctx.mats.get('window') as THREE.MeshLambertMaterial).emissiveIntensity = this.lamp * Math.max(0, 1 - this.fallen / 2.6);
      if (this.source) this.source.visible = this.fallen < 2.1;
    }
    if (this.source) {
      this.source.rotation.y = time * 0.6;
      this.source.position.y += (3.3 + Math.sin(time * 1.4) * 0.08 - this.source.position.y) * 0.2;
    }
    for (const c of state.crystals) {
      const s = this.crystals.get(c.id);
      if (!s) continue;
      const out = this.fallen > 0.15 + 0.22 * c.id;
      s.k = damp(s.k, out ? 0 : c.tower === null ? 0.35 : 0.8 + c.flow * 0.12, 6, dt);
      s.glow.value = s.k;
      if (s.gem) s.gem.rotation.y = time * (c.tower === null ? 0.4 : 1.8);
    }
    for (const r of state.relays) {
      const s = this.towers.get(r.id);
      if (!s) continue;
      // светит, пока через него идёт хоть один луч
      let run = 0;
      // на темени светит сама: ровно горит и разгорается от раздачи
      if (r.crest) {
        run = 0.75 + 0.08 * Math.sin(time * 2.6);
        for (const f of r.feeds) run += f.flow * 0.05;
      }
      for (const c of state.crystals) if (c.turning <= 0 && (c.tower === r.id || c.via.includes(r.id))) run += 0.45 + c.flow * 0.15;
      s.k = damp(s.k, this.fallen > 0.8 ? 0 : run ? Math.min(1.8, 0.5 + run) : 0.18, 8, dt);
      s.glow.value = s.k;
      if (s.gem) s.gem.rotation.y = time * (run ? 2.2 : 0.3);
    }
    for (const t of state.towers) {
      const s = this.towers.get(t.id);
      if (!s) continue;
      const low = t.mana < t.maxMana * 0.2;
      const heat = t.kind === 'ray' ? t.heat * 1.1 - 0.25 : 0;
      s.k = damp(s.k, this.fallen > 1.5 ? 0 : t.hungry || low ? 0.12 + 0.2 * +(Math.sin(time * 9) > 0.3) : 1 + heat + t.boost * 0.9, 10, dt);
      s.glow.value = s.k;
      if (!s.gem) continue;
      if (t.kind === 'ray') this.follow(s, t, game);
      else if (t.kind === 'gale') {
        // разгон выстрелом, дальше затихает до ленивого вращения
        s.spin = damp(s.spin, 1.1 + t.boost * 2, 1.3, game);
        s.gem.rotation.y = s.yaw = (s.yaw + s.spin * game) % (Math.PI * 2);
      } else if (t.kind === 'depth') this.hammer(s, t, game);
      else s.gem.rotation.y = time * (0.5 + t.boost * 2);
    }
    this.ride();
  }
  /** Линза ведёт цель; без цели медленно обводит долину, как маяк. */
  private follow(s: Shown, t: Tower, game: number) {
    const q = t.target === null ? null : this.ctx.entities.enemy(t.target);
    if (q) {
      const dx = q.x - s.top.x,
        dz = q.z - s.top.z,
        tilt = clamp(Math.atan2(s.top.y - q.y - q.h * 0.5, Math.hypot(dx, dz)), -0.35, 0.35);
      s.yaw += turn(Math.atan2(dx, dz) - s.yaw) * (1 - Math.exp(-11 * game));
      s.tilt = damp(s.tilt, tilt, 8, game);
    } else {
      s.yaw += 0.35 * game;
      s.tilt = damp(s.tilt, 0.12, 3, game);
    }
    s.gem!.rotation.set(s.tilt, s.yaw, 0, 'YXZ');
  }
  /** Молот: внизу ровно в шаг выстрела, лежит миг и всю перезарядку поднимается. Высота — прямо из State. */
  private hammer(s: Shown, t: Tower, game: number) {
    const left = clamp(t.reload * this.ctx.sim.info('depth').rate * 1.12, 0, 1),
      to = ease.io(left);
    // spin здесь — ход: 1 — внизу
    s.spin = to > s.spin ? to : damp(s.spin, to, 24, game);
    s.gem!.position.y = s.rest - DROP * s.spin;
  }
}
