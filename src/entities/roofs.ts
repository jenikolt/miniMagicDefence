// Что под летуном: земля, крыши замка и башни. Сбитый падает на крышу, а не внутрь стен; летящий проходит над ними.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { groundY, RISE } from '../core/layout';
const N = 12, // мерок на сторону замка
  SIDE = 5,
  /** Просвет под брюхом над крышей и над башней. */
  GAP = 0.8,
  TOWER = 1.7;
export class Roofs {
  /** Высоты замка от его основания; модель одна, меряем один раз. */
  private castle: Float32Array | null = null;
  private posts = new Uint8Array(0);
  private spots = new Map<number, { x: number; z: number }>();
  constructor(private ctx: Ctx) {}
  measure(castle: THREE.Object3D, source: THREE.Object3D | null) {
    if (this.castle) return;
    castle.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(),
      from = new THREE.Vector3(),
      down = new THREE.Vector3(0, -1, 0),
      { x, y, z } = castle.position,
      list: THREE.Object3D[] = [];
    castle.traverse(o => {
      let p: THREE.Object3D | null = o;
      while (p && p !== source) p = p.parent;
      if (!p && (o as THREE.Mesh).isMesh) list.push(o);
    });
    const map = (this.castle = new Float32Array(N * N));
    for (let i = 0; i < N * N; i++) {
      from.set(x + (((i % N) + 0.5) / N - 0.5) * SIDE, y + 10, z + ((((i / N) | 0) + 0.5) / N - 0.5) * SIDE);
      ray.set(from, down);
      const hit = ray.intersectObjects(list, false)[0];
      map[i] = hit ? Math.max(0, 10 - hit.distance) : 0;
    }
  }
  /** Постройки изменились. */
  sync() {
    const { level, state } = this.ctx.sim,
      n = level.size * level.size;
    if (this.posts.length !== n) this.posts = new Uint8Array(n);
    else this.posts.fill(0);
    this.spots.clear();
    for (const l of [state.towers, state.relays])
      for (const p of l) {
        this.posts[p.cell.z * level.size + p.cell.x] = 1;
        this.spots.set(p.id, p.cell);
      }
  }
  /** Клетка башни или призмы. */
  spot(id: number) {
    return this.spots.get(id) ?? null;
  }
  private get aloft() {
    return this.ctx.sim.state.roam?.since != null;
  }
  /** Самое высокое под замком: земля, холмы и башни по обе стороны от него — где он нарисован и куда уже дошёл. */
  top(x: number, z: number, x1: number, z1: number) {
    const S = this.ctx.sim.level.size;
    let y = 0;
    for (let b = -2; b <= 2; b++)
      for (let a = -2; a <= 2; a++)
        for (const [px, pz] of [[x + a, z + b], [x1 + a, z1 + b]])
          if (px >= 0 && pz >= 0 && px < S && pz < S) y = Math.max(y, Math.min(2.1, this.ground(px, pz)) + (this.posts[(pz | 0) * S + (px | 0)] ? TOWER + 0.5 : 0));
    return y;
  }
  ground(x: number, z: number) {
    return groundY(this.ctx.sim.level, x, z);
  }
  /** Сколько клеток (по x и z сразу) перед фигурой в сторону зрителя свободно: ни холма, ни башни, ни стены. Башня сбоку не мешает. Не больше most. */
  room(x: number, z: number, most: number) {
    const { level } = this.ctx.sim,
      S = level.size,
      { x: cx, z: cz } = level.castle,
      // холм в одну ступень закрывает только ступни: через него вожак виден весь
      h = this.ground(x, z) + RISE + 0.1;
    for (let k = 0.3; k <= most + 0.3; k += 0.3)
      for (const w of [-0.7, 0, 0.7]) {
        const px = x + k + w,
          pz = z + k - w;
        if (px < 0 || pz < 0 || px >= S || pz >= S) continue;
        if ((!this.aloft && Math.abs(px - cx - 0.5) < SIDE / 2 && Math.abs(pz - cz - 0.5) < SIDE / 2) || (this.posts[(pz | 0) * S + (px | 0)] && (px | 0) + (pz | 0) + 1 > x + z + 0.8) || this.ground(px, pz) > h) return Math.max(0, k - 0.6);
      }
    return most;
  }
  /** Можно ли показать стоящего в (rx, rz) в точке (x, z): та же ступень, не вода, не стена и не башня. */
  same(rx: number, rz: number, x: number, z: number) {
    const { level } = this.ctx.sim,
      S = level.size,
      { x: cx, z: cz } = level.castle,
      { height, ground } = level.layers;
    if (x < 0 || z < 0 || x >= S || z >= S) return false;
    if (!this.aloft && Math.abs(x - cx - 0.5) < SIDE / 2 + 0.2 && Math.abs(z - cz - 0.5) < SIDE / 2 + 0.2) return false;
    const i = Math.floor(z) * S + Math.floor(x);
    return height[i] === height[Math.floor(rz) * S + Math.floor(rx)] && ground[i] !== 2 && !this.posts[i];
  }
  private roof(x: number, z: number) {
    if (this.aloft) return 0;
    const c = this.ctx.sim.level.castle,
      i = Math.floor(((x - c.x - 0.5) / SIDE + 0.5) * N),
      j = Math.floor(((z - c.z - 0.5) / SIDE + 0.5) * N);
    return this.castle && i >= 0 && j >= 0 && i < N && j < N ? this.castle[j * N + i] : 0;
  }
  floor(x: number, z: number) {
    return this.ground(x, z) + this.roof(x, z);
  }
  /** Высота полёта над этим местом: fly над землёй, но не ниже просвета над крышей. */
  sky(x: number, z: number, fly: number) {
    const g = this.ground(x, z),
      s = this.ctx.sim.level.size,
      r = this.roof(x, z),
      post = x >= 0 && z >= 0 && x < s && z < s && this.posts[(z | 0) * s + (x | 0)] ? TOWER : 0;
    return g + Math.max(fly, r || post ? Math.max(r, post) + GAP : 0);
  }
}
