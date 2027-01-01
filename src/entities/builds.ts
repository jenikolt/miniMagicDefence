// Замок, кристаллы, башни: модели на своих местах, рост, поломка, свечение по мане.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx } from '../core/types';
import { PPU_Y, RELAY_TOP, TOWER_TOP, crystalSpot, groundY } from '../core/layout';
import { ArtMaterial } from '../art/shade';
import { clamp, damp, ease, tween } from '../core/anim';
import type { MatName } from '../core/types';
import type { Relay, Tower } from '../sim/schema';
import type { Roofs } from './roofs';
/** На сколько падает молот Глубины. */
const DROP = 0.7,
  /** Просвет между днищем летящей глыбы и самым высоким под ней, вместе с самой глыбой. */
  AIR = 2.1,
  /** Game pixels per cell across the screen, as in glsl-model.ts. */
  PX = 20,
  /** Cells the castle moves before its shadow is redrawn: about one game pixel. */
  SHADE_STEP = 0.03,
  /** Spring rate of the height change, 1/s. */
  CLIMB = 3.2,
  /** Провал под башней: наклон на экране, радианы, и насколько просела. */
  LEAN = 0.2,
  SAG = 0.26,
  /** Дольше обычного поворота луча (TURN в правилах): кристалл погашен Змеем. */
  QUENCHED = 0.8;
/** Ось взгляда вдоль земли: наклон вокруг неё виден на экране целиком. */
const VIEW = new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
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
  /** Склеенные светящиеся добавки уровней. */
  halo: THREE.Mesh | null;
  top: THREE.Vector3;
  /** Высота подвижной части в покое; её поворот, наклон, скорость или ход. */
  rest: number;
  yaw: number;
  tilt: number;
  spin: number;
  /** Уровень и путь, которые сейчас видны. */
  look: string;
  /** Сколько раз начинала расти: общей сеткой становится после последнего. */
  grows: number;
  /** Место основания и высота точки магии. */
  foot: THREE.Vector3;
  tall: number;
  /** 0 — стоит ровно, 1 — провалилась и покосилась; скорость. */
  lean: number;
  sway: number;
  /** На какой высоте над основанием полоска запаса не задевает верх. */
  crown: number;
}
/** Кусок общей сетки, который едет за своим узлом. */
interface Piece {
  o: THREE.Object3D;
  geo: THREE.BufferGeometry;
  from: number;
  was: THREE.Matrix4;
}
/** Переложить вершины куска туда, где сейчас его узел. */
function carry(into: THREE.BufferGeometry, p: Piece, part = false) {
  p.o.updateWorldMatrix(true, false);
  const m = p.o.matrixWorld;
  // стоит на месте — вершины уже там
  if (p.was.equals(m)) return;
  p.was.copy(m);
  const pos = into.attributes.position as THREE.BufferAttribute,
    nor = into.attributes.normal as THREE.BufferAttribute,
    { position, normal } = p.geo.attributes;
  for (let i = 0; i < position.count; i++) {
    V.fromBufferAttribute(position, i).applyMatrix4(m);
    pos.setXYZ(p.from + i, V.x, V.y, V.z);
    V.fromBufferAttribute(normal, i).transformDirection(m);
    nor.setXYZ(p.from + i, V.x, V.y, V.z);
  }
  // правим только свой кусок общей сетки
  if (part) for (const a of [pos, nor]) a.addUpdateRange(p.from * 3, position.count * 3);
  pos.needsUpdate = nor.needsUpdate = true;
}
export class Builds {
  private root = new THREE.Group();
  private castle: THREE.Group | null = null;
  private source: THREE.Object3D | null = null;
  private towers = new Map<number, Shown>();
  private crystals = new Map<number, Shown>();
  /** Летящий замок: свои склеенные сетки внутри castle, чтобы двигать его целиком. */
  private hull: THREE.Group | null = null;
  /** Smooth flight position; the group itself stands on the game pixel grid, or its pattern would shimmer. */
  private at = new THREE.Vector3();
  private home = new THREE.Vector3();
  private skins: ArtMaterial[] = [];
  private climb = 0;
  private shaded = new THREE.Vector3(1e9, 0, 0);
  /** False until the first flight frame: a loaded castle starts at its height. */
  private aired = false;
  /** Неподвижные части замка и башен, склеенные по материалам. */
  private solid = new THREE.Group();
  /** Корпуса подвижных частей: прожекторы, рамы парусов, молоты. Одна сетка на материал, вершины едут за узлами здесь, а не в шейдере:
   * повторам (InstancedMesh) нужен второй тяжёлый шейдер, и его сборка останавливала бой на 8 секунд. Проверка — qa/freeze.mjs. */
  private rigs: { geo: THREE.BufferGeometry; parts: Piece[] }[] = [];
  /** Стены каждой башни внутри общей сетки: по ним она косится, оставаясь склеенной. */
  private walls = new Map<Shown, { geo: THREE.BufferGeometry; p: Piece }[]>();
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
    return { g, gem, glow, material, k: 1, busy: false, halo: null, top, rest: gem?.position.y ?? 0, yaw: 0.6, tilt: 0, spin: 0, look: '', grows: 0, foot: new THREE.Vector3(), tall: 0, lean: 0, sway: 0, crown: 0 };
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
    const { map: level } = this.ctx.sim,
      c = level.castle;
    this.hull = null;
    for (const m of this.skins) m.dispose();
    this.skins = [];
    this.climb = 0;
    this.aired = false;
    this.castle = this.ctx.assets.model('castle');
    this.castle.position.set(c.x + 0.5, groundY(level, c.x + 0.5, c.z + 0.5), c.z + 0.5);
    this.home.copy(this.castle.position);
    this.at.copy(this.home);
    this.source = this.castle.getObjectByName('source') ?? null;
    this.root.add(this.castle);
    this.roofs.measure(this.castle, this.source);
    this.hover(1e3);
    this.sync(false);
    this.ctx.shadowsDirty();
  }
  castlePos(): Readonly<THREE.Vector3> {
    return this.castle!.position;
  }
  /** Замок в полёте: высота — над всем, что под ним. */
  private hover(game: number) {
    const r = this.ctx.sim.state.roam,
      p = this.at;
    if (!r || r.since === null) return;
    const k = 1 - Math.exp(-14 * game),
      x = p.x + (r.x - p.x) * k,
      z = p.z + (r.z - p.z) * k,
      goal = (this.roofs.top(x, z, r.x, r.z) + AIR) * ease.io(r.lift),
      dt = Math.min(game, 0.05);
    if (!this.aired) {
      this.aired = true;
      p.y = goal - 1e-3;
    }
    this.climb += (CLIMB * CLIMB * (goal - p.y) - 2 * CLIMB * this.climb) * dt;
    const still = Math.abs(goal - p.y) < 2e-3 && Math.abs(this.climb) < 0.02;
    if (still) this.climb = 0;
    const y = still ? goal : p.y + this.climb * dt;
    if (Math.abs(x - p.x) + Math.abs(y - p.y) + Math.abs(z - p.z) < 1e-4) return;
    p.set(x, y, z);
    const g = this.castle!.position,
      h = this.home,
      u = Math.round((x - h.x - z + h.z) * PX) / PX,
      v = Math.round(((x - h.x + z - h.z) * PX) / 2) / (PX / 2);
    g.set(h.x + (u + v) / 2, h.y + Math.round((y - h.y) * PPU_Y) / PPU_Y, h.z + (v - u) / 2);
    for (const m of this.skins) m.shift.subVectors(g, h);
    for (const [id, s] of this.crystals) {
      const q = crystalSpot(id);
      s.g.position.set(g.x + q.x, g.y + q.y, g.z + q.z);
      s.top.set(g.x + q.x, g.y + q.y + 0.45, g.z + q.z);
    }
    if (this.shaded.distanceTo(p) < SHADE_STEP && !(still && x === r.x && z === r.z)) return;
    this.shaded.copy(p);
    this.ctx.shadowsDirty();
  }
  /** Own copy of a patterned material: same program, its own shift. Windows stay shared: they go out with the castle. */
  private skin(mat: THREE.Material) {
    if (!(mat instanceof ArtMaterial) || mat.name === 'window') return mat;
    const m = mat.clone();
    this.skins.push(m);
    return m;
  }
  /** Склеить замок отдельно от земли: по сетке на материал и глыба снизу. */
  private free() {
    const c = this.castle!,
      by = new Map<THREE.Material, THREE.BufferGeometry[]>(),
      hull = (this.hull = new THREE.Group()),
      back = c.matrixWorld.clone().invert(),
      walk = (o: THREE.Object3D) => {
        if (o === this.source || !o.visible) return;
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          const mat = m.material as THREE.Material;
          by.set(mat, [...(by.get(mat) ?? []), m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(back)]);
          m.layers.disable(0);
        }
        o.children.forEach(walk);
      };
    walk(c);
    for (const [mat, list] of by) {
      const geo = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!geo) continue;
      const m = new THREE.Mesh(geo, this.skin(mat));
      m.castShadow = m.receiveShadow = true;
      hull.add(m);
    }
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 0.7, 1.5, 9, 2).toNonIndexed(), this.skin(this.ctx.mats.get('rock')));
    rock.geometry.computeVertexNormals();
    rock.position.y = -0.76;
    rock.castShadow = true;
    hull.add(rock);
    c.add(hull);
  }
  private dropSolid() {
    for (const m of this.solid.children) (m as THREE.Mesh).geometry.dispose();
    this.solid.clear();
    this.rigs = [];
    this.walls.clear();
  }
  /** Собрать неподвижное заново: десятки башен — один вызов на материал. */
  private weld() {
    this.dropSolid();
    this.root.updateMatrixWorld(true);
    const by = new Map<THREE.Material, { geo: THREE.BufferGeometry; s: Shown | null; m: THREE.Mesh }[]>(),
      take = (g: THREE.Object3D, own: Shown | null, moving: (THREE.Object3D | null)[]) => {
        const walk = (o: THREE.Object3D) => {
          if (moving.includes(o) || !o.visible) return;
          const m = o as THREE.Mesh;
          if (m.isMesh && m.material !== own?.material) {
            const mat = m.material as THREE.Material,
              geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
            by.set(mat, [...(by.get(mat) ?? []), { geo, s: own, m }]);
            m.layers.disable(0);
          }
          o.children.forEach(walk);
        };
        walk(g);
      };
    if (this.ctx.sim.state.roam?.since != null) this.hull || this.free();
    else if (this.castle) take(this.castle, null, [this.source]);
    for (const s of this.towers.values())
      if (!s.busy) {
        take(s.g, s, [s.gem]);
        this.fuse(s);
      }
    for (const [mat, list] of by) {
      const geo = mergeGeometries(list.map(q => q.geo));
      let from = 0;
      for (const q of list) {
        if (geo && q.s) {
          const w = this.walls.get(q.s) ?? [];
          w.push({ geo, p: { o: q.m, geo: q.m.geometry, from, was: q.m.matrixWorld.clone() } });
          this.walls.set(q.s, w);
        }
        from += q.geo.attributes.position.count;
        q.geo.dispose();
      }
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
  private halos = new Map<string, THREE.BufferGeometry | null>();
  /** Светящиеся добавки уровней: материал у башни свой, потому с чужими не склеить, зато все вместе — один вызов вместо двух-трёх. */
  private fuse(s: Shown) {
    s.halo?.removeFromParent();
    s.halo = null;
    const list: THREE.Mesh[] = [],
      walk = (o: THREE.Object3D) => {
        if (o === s.gem || !o.visible) return;
        if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === s.material) list.push(o as THREE.Mesh);
        o.children.forEach(walk);
      };
    walk(s.g);
    if (list.length < 2) return;
    const key = s.g.name + s.look;
    let geo = this.halos.get(key);
    if (geo === undefined) {
      const back = s.g.matrixWorld.clone().invert(),
        cut = list.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(back));
      geo = mergeGeometries(cut);
      for (const g of cut) g.dispose();
      this.halos.set(key, geo);
    }
    if (!geo) return;
    for (const m of list) m.layers.disable(0);
    s.halo = new THREE.Mesh(geo, s.material);
    s.halo.castShadow = list[0].castShadow;
    s.halo.receiveShadow = list[0].receiveShadow;
    s.g.add(s.halo);
  }
  private ride() {
    for (const { geo, parts } of this.rigs) for (const p of parts) carry(geo, p);
  }
  /** Вернуть башне собственные сетки: перед падением. */
  private loose(s: Shown) {
    s.busy = true;
    s.halo?.removeFromParent();
    s.halo = null;
    s.g.traverse(o => o.layers.enable(0));
  }
  /** Рост 0.45 с. Пока растёт, башня стоит отдельно от общей сетки. */
  private grow(id: number, s: Shown, f: (k: number) => void) {
    const n = ++s.grows;
    this.loose(s);
    f(0);
    tween(0.45, k => {
      f(k);
      this.ctx.shadowsDirty();
    }, ease.back).then(() => {
      if (s.grows !== n) return;
      s.busy = false;
      if (this.towers.get(id) === s) this.weld();
    });
  }
  /** Верх по уровню и пути: до третьего lv2, дальше lv2 и своё lv3a, lv3b или, без пути, lv3. Смена верха растёт из своего низа. */
  private dress(t: Tower, s: Shown, anim: boolean) {
    const look = Math.min(t.level, 3) + (t.path ?? '');
    if (s.look === look) return;
    const first = !s.look,
      node = (n: string) => s.g.getObjectByName(n) ?? null,
      top = t.level < 3 ? null : ((t.path && node('lv3' + t.path)) ?? node('lv3'));
    s.look = look;
    const fresh: { o: THREE.Object3D; y: number; low: number }[] = [];
    for (const o of ['lv2', 'lv3', 'lv3a', 'lv3b'].map(node)) {
      if (!o) continue;
      const on = o === top || (o.name === 'lv2' && t.level >= 2);
      if (on && !o.visible) {
        // низ надстройки над её осью: растёт отсюда вверх, а не от земли
        const y = (o.userData.y ??= o.position.y) as number;
        o.position.y = y;
        o.scale.set(1, 1, 1);
        o.updateWorldMatrix(true, true);
        fresh.push({ o, y, low: Math.max(0, new THREE.Box3().setFromObject(o).min.y - o.getWorldPosition(V).y) });
      }
      o.visible = on;
    }
    s.crown = Math.max(s.tall + 0.42, t.path && top ? this.peak(top, t.kind + look) + 0.18 : 0);
    if (first || !anim || !fresh.length) return;
    this.grow(t.id, s, k => {
      for (const { o, y, low } of fresh) {
        const h = Math.max(0.05, k);
        o.scale.set(0.55 + 0.45 * k, h, 0.55 + 0.45 * k);
        o.position.y = y + low * (1 - h);
      }
      // вся башня приседает и выпрямляется под новым верхом
      const q = 0.07 * Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
      s.g.scale.set(1 + q, 1 - q, 1 + q);
    });
  }
  private peaks = new Map<string, number>();
  /** Верх надстройки на экране в полосе шириной с полоску запаса; ответ — высота над основанием, которая рисуется там же. */
  private peak(o: THREE.Object3D, key: string) {
    const had = this.peaks.get(key);
    if (had !== undefined) return had;
    const W = 11 / 20, // пол-полоски: (x − z) в клетках
      base = o.parent!,
      at = new THREE.Vector3();
    let top = 0;
    base.updateWorldMatrix(true, true);
    const back = base.matrixWorld.clone().invert();
    o.traverse(q => {
      const m = q as THREE.Mesh;
      if (!m.isMesh) return;
      const { position } = m.geometry.attributes,
        idx = m.geometry.index,
        n = idx ? idx.count : position.count,
        pt = (i: number) => {
          at.fromBufferAttribute(position, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld).applyMatrix4(back);
          return [at.x - at.z, at.y - (at.x + at.z) * 0.408] as const;
        };
      for (let i = 0; i < n; i++) {
        // ребро, обрезанное полосой: на срезе прямая, хватает его концов
        const a = pt(i),
          b = pt(i - (i % 3) + ((i + 1) % 3)),
          d = b[0] - a[0];
        if (Math.min(a[0], b[0]) > W || Math.max(a[0], b[0]) < -W) continue;
        for (const [p0, dir] of [[a, 1], [b, -1]] as const) {
          const u = clamp(p0[0], -W, W),
            k = Math.abs(d) < 1e-6 ? 0 : ((u - p0[0]) / d) * dir;
          top = Math.max(top, p0[1] + (b[1] - a[1]) * dir * k);
        }
      }
    });
    this.peaks.set(key, top);
    return top;
  }
  /** Сколько над точкой магии свободное место для полоски запаса. */
  headroom(id: number) {
    const s = this.towers.get(id);
    return s ? s.crown - s.tall : 0.42;
  }
  /** Наклон и осадка: k 0..1. Точка магии едет вместе с верхом, лучи за ней. */
  private tip(s: Shown, id: number, k: number) {
    const a = LEAN * k * (id & 1 ? 1 : -1);
    s.lean = k;
    s.g.quaternion.setFromAxisAngle(VIEW, a);
    s.g.position.set(s.foot.x, s.foot.y - SAG * k, s.foot.z);
    s.top.set(0, s.tall, 0).applyQuaternion(s.g.quaternion).add(s.g.position);
  }
  /** Крот провалил землю: рывком вниз с отскоком, потом медленно встаёт. Цель — numb из State. */
  private slump(s: Shown, t: Tower, game: number) {
    const to = t.numb > 0 ? 1 : 0;
    if (game <= 0 || (s.lean === to && !s.sway)) return;
    for (let left = game; left > 1e-6; left -= 0.02) {
      const h = Math.min(left, 0.02);
      s.sway += ((to - s.lean) * (to ? 110 : 34) - s.sway * (to ? 9 : 8)) * h;
      s.lean += s.sway * h;
    }
    const rest = Math.abs(to - s.lean) < 0.004 && Math.abs(s.sway) < 0.03;
    if (rest) s.sway = 0;
    this.tip(s, t.id, rest ? to : s.lean);
    for (const w of this.walls.get(s) ?? []) carry(w.geo, w.p, true);
    this.ctx.shadowsDirty();
  }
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
        s.foot.set(x, y, z);
        s.tall = s.top.y - y;
        this.towers.set(t.id, s);
        if ('numb' in t && t.numb > 0) this.tip(s, t.id, 1);
        if (anim) {
          const g = s.g;
          this.grow(t.id, s, k => g.scale.set(1.25 - 0.25 * k, Math.max(0.02, k), 1.25 - 0.25 * k));
        }
      }
      if (kind) this.dress(t as Tower, s, anim);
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
    this.hover(game);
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
      s.k = damp(s.k, out ? 0 : c.turning > QUENCHED ? 0.06 : c.tower === null ? 0.35 : 0.8 + c.flow * 0.12, 6, dt);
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
      this.slump(s, t, game);
      const low = t.mana < t.maxMana * 0.2;
      const heat = t.kind === 'ray' ? t.heat * 1.1 - 0.25 : 0;
      s.k = damp(s.k, this.fallen > 1.5 || t.numb > 0 ? 0.05 : t.hungry || low ? 0.12 + 0.2 * +(Math.sin(time * 9) > 0.3) : 1 + heat + t.boost * 0.9, 10, dt);
      s.glow.value = s.k;
      if (!s.gem) continue;
      if (t.kind === 'ray') this.follow(s, t, game);
      else if (t.kind === 'gale') {
        // разгон выстрелом, дальше затихает до ленивого вращения
        s.spin = damp(s.spin, 1.1 + t.boost * 2, 1.3, game);
        s.gem.rotation.y = s.yaw = (s.yaw + s.spin * game) % (Math.PI * 2);
      } else if (t.kind === 'depth') this.hammer(s, t, game);
      else s.gem.rotation.y = s.yaw = (s.yaw + (t.numb > 0 ? 0 : 0.5 + t.boost * 2) * dt) % (Math.PI * 2);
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
