// Деревья, камни, руины, ворота. Всё неподвижно, поэтому слито в одну сетку на материал: вызовов меньше, чем у повторов InstancedMesh.
// Убрать предмет с клетки — стянуть его вершины в точку.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CRAG, type Cell, type Gate } from '../sim/schema';
import { RISE } from '../core/layout';
import { bogAt, wetAt } from '../art/shore';
import { hash, noise, OUT, type Land } from './land';
interface Piece {
  mat: string;
  p: Float32Array;
  n: Float32Array;
  i: ArrayLike<number>;
}
interface Batch {
  p: number[];
  n: number[];
  i: number[];
  mesh: THREE.Mesh | null;
}
const flip = new THREE.Quaternion(),
  UP = new THREE.Vector3(0, 1, 0);
export class Decor {
  root = new THREE.Group();
  /** Места огней — дымок и искры. */
  fires: THREE.Vector3[] = [];
  /** Кроны и кусты — возле них живут светлячки. */
  nooks: THREE.Vector3[] = [];
  private lib = new Map<string, Piece[]>();
  private batches = new Map<string, Batch>();
  private cells = new Map<number, { b: Batch; from: number; to: number }[]>();
  private size = 48;
  constructor(private ctx: Ctx) {}
  private pieces(name: string) {
    let l = this.lib.get(name);
    if (l) return l;
    l = [];
    if (this.ctx.assets.has(name)) {
      const g = this.ctx.assets.model(name);
      g.updateMatrixWorld(true);
      g.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const q = m.geometry.clone().applyMatrix4(m.matrixWorld);
        l!.push({ mat: (m.material as THREE.Material).name, p: q.attributes.position.array as Float32Array, n: q.attributes.normal.array as Float32Array, i: q.index!.array });
      });
    }
    this.lib.set(name, l);
    return l;
  }
  private put(name: string, x: number, y: number, z: number, turn = 0, k = 1, cell = -1, mat = '') {
    if (name === 'reed') turn = ((turn % 1) - 0.5) * 1.1; // листья односторонние: лицом к зрителю
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), flip.setFromAxisAngle(UP, turn), new THREE.Vector3(k, k, k)),
      e = m.elements;
    for (const s of this.pieces(name)) {
      const as = mat || s.mat;
      let b = this.batches.get(as);
      if (!b) this.batches.set(as, (b = { p: [], n: [], i: [], mesh: null }));
      const from = b.p.length / 3;
      for (let i = 0; i < s.p.length; i += 3) {
        const [a, c, d] = [s.p[i], s.p[i + 1], s.p[i + 2]],
          [u, v, w] = [s.n[i], s.n[i + 1], s.n[i + 2]];
        b.p.push(e[0] * a + e[4] * c + e[8] * d + e[12], e[1] * a + e[5] * c + e[9] * d + e[13], e[2] * a + e[6] * c + e[10] * d + e[14]);
        b.n.push((e[0] * u + e[4] * v + e[8] * w) / k, (e[1] * u + e[5] * v + e[9] * w) / k, (e[2] * u + e[6] * v + e[10] * w) / k);
      }
      for (let i = 0; i < s.i.length; i++) b.i.push(s.i[i] + from);
      if (cell >= 0) {
        const c = this.cells.get(cell) ?? [];
        c.push({ b, from, to: b.p.length / 3 });
        this.cells.set(cell, c);
      }
    }
  }
  private gate(l: Land, g: Gate) {
    const [ox, oz] = OUT[g.side],
      front = ox + oz > 0,
      x = g.cell.x + 0.5,
      z = g.cell.z + 0.5,
      // модель гнётся к +X: левый и правый когти смотрят на дорогу
      k = front ? 0.85 : 1.15,
      side = front ? 1.75 : 2.05;
    for (const s of [-1, 1]) {
      const d = 1.35,
        px = x + ox * d + (ox ? 0 : s * side),
        pz = z + oz * d + (oz ? 0 : s * side),
        turn = ox ? (s > 0 ? Math.PI / 2 : -Math.PI / 2) : s > 0 ? Math.PI : 0,
        y = l.h(Math.floor(px), Math.floor(pz)) * RISE;
      this.put('horn', px, Math.max(y, 0) - 0.05, pz, turn, k);
      if (l.h(Math.floor(px), Math.floor(pz)) < 0) this.put('boulder_b', px, y, pz, 1, 1.15);
      const bx = px - ox * 1.75 + (ox ? 0 : s * 0.25),
        bz = pz - oz * 1.75 + (oz ? 0 : s * 0.25),
        by = l.h(Math.floor(bx), Math.floor(bz)) * RISE;
      this.put('brazier', bx, by, bz, s, 0.9);
      this.fires.push(new THREE.Vector3(bx, by + 0.85, bz));
    }
  }
  /** Камни утёса: по краю вершины клыки до CRAG_TOP, внутри глыбы, на уступах осыпь. Верх нигде не выше CRAG_TOP. */
  private rocks(l: Land, x: number, z: number, hides: boolean) {
    const h = l.h(x, z),
      r = hash(x, z, 91),
      turn = r * 40,
      k = 0.82 + hash(x, z, 92) * 0.18,
      px = x + 0.5 + (hash(x, z, 93) - 0.5) * 0.14,
      pz = z + 0.5 + (hash(x, z, 94) - 0.5) * 0.14,
      put = (n: string, q = k) => this.put(n, px, h * RISE, pz, turn, q);
    if (l.crest(x, z)) {
      // темя: место под призму, кромка как у площадок башен, но серая
      this.put('pad', x + 0.5, h * RISE, z + 0.5, (Math.floor(r * 4) * Math.PI) / 2, 1, -1, 'stoneLight');
      return;
    }
    if (h >= CRAG) {
      // сзади клыки отодвинуты от плиты
      const ax = l.crest(x + 1, z) ? -0.2 : 0,
        az = l.crest(x, z + 1) ? -0.2 : 0;
      // три клетки к зрителю — только осыпь, дальше низкие глыбы: призма видна целиком
      if (l.crest(x - 1, z) || l.crest(x, z - 1) || l.crest(x - 1, z - 1)) {
        if (r < 0.7) put('crag_low', 0.62);
        return;
      }
      if (l.crest(x - 2, z - 1) || l.crest(x - 1, z - 2) || l.crest(x - 2, z - 2)) {
        put(r < 0.6 ? 'crag_c' : 'crag_low', 0.75);
        return;
      }
      const rim = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => l.h(x + i, z + j) < CRAG);
      this.put(rim ? (r < 0.45 ? 'crag_a' : r < 0.75 ? 'crag_b' : 'crag_c') : r < 0.75 ? 'crag_c' : 'crag_b', px + ax, h * RISE, pz + az, turn, (rim && r < 0.45 ? 0.93 + 0.07 * k : k) * (ax || az ? 0.86 : 1));
    } else if (hides) {
      if (r < 0.4) put('crag_low', 0.6);
    } else {
      // плиты у стены: стена — в сторону соседа повыше; модель прислонена к −X−Z, видимая зрителю сторона
      const wall = l.h(x - 1, z) > h || l.h(x, z - 1) > h;
      if (wall && r < 0.48) this.put('crag_d', px - 0.12, h * RISE, pz - 0.12, (r - 0.3) * 1.6, k);
      else if (r > 0.48) put(r < 0.6 ? 'crag_c' : 'crag_low');
    }
  }
  build(l: Land) {
    this.clear();
    const { n, level } = l,
      { build, decor, height } = level.layers;
    this.size = n;
    const wet = wetAt(level),
      bog = bogAt(level),
      dry = !!level.mission?.modifiers?.includes('drought'),
      reeds = decor.includes(5); // камыш расставили правила; иначе — сами
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const c = z * n + x,
          y = height[c] * RISE,
          r = hash(x, z, 61),
          turn = hash(x, z, 62) * 6.28,
          k = 0.85 + hash(x, z, 63) * 0.3,
          px = x + 0.5 + (hash(x, z, 64) - 0.5) * 0.3,
          pz = z + 0.5 + (hash(x, z, 65) - 0.5) * 0.3,
          free = l.toTrail(px, pz) > 0.95;
        if (build[c] === 2) {
          this.put('pad', x + 0.5, y, z + 0.5, (Math.floor(r * 4) * Math.PI) / 2);
          continue;
        }
        const d = decor[c],
          g = level.layers.ground[c];
        // место башни позади (выше по экрану) должно остаться на виду
        let hides = false;
        for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) if ((i || j) && x >= i && z >= j && build[(z - j) * n + x - i] === 2) hides = true;
        if (l.crag(x, z)) {
          this.rocks(l, x, z, hides);
          continue;
        }
        if (g > 1) {
          if (g === 4) this.put('ford', x + 0.5, y, z + 0.5, (Math.floor(r * 4) * Math.PI) / 2, 0.95);
          else if (g === 3) {
            if (bog(px, pz) < 0) continue;
            if (!hides && (reeds ? d === 5 : r < 0.2)) this.put('reed', px, y, pz, turn, k);
            else if (r > 0.72) this.put('low_mound', px, y, pz, turn, k);
          } else {
            // у воды камыш и камни жмутся к линии берега; она рваная, поэтому ищем точку в клетке
            for (let q = 0; q < 5 && r < 0.62 && !(reeds && r < 0.3); q++) {
              const sx = x + 0.1 + 0.8 * hash(x, z, 101 + q),
                sz = z + 0.1 + 0.8 * hash(x, z, 111 + q),
                w = wet(sx, sz);
              if (w < -0.1 || w > 0.14) continue;
              if (r > 0.42) this.put('low_stones', sx, y - 0.05, sz, turn, 0.9);
              else if (!hides) this.put('reed', sx, y - 0.03, sz, turn, k * 0.92);
              break;
            }
          }
          continue;
        }
        if (d === 5 && !g) {
          if (!hides && free) this.put('reed', px, y, pz, turn, k, c);
          continue;
        }
        if (!g && !height[c] && (wet(px, pz) > -0.12 || bog(px, pz) > -0.05)) continue; // берег заходит на клетку
        if (d && d < 5 && free && !g) {
          const low = build[c] === 1 || hides,
            edge = Math.max(x, z) > n - 5;
          if (low) this.put(['low_bush', 'low_stones', 'low_bush', 'low_ruin'][d - 1] === 'low_bush' && r < 0.25 ? 'low_stump' : ['low_bush', 'low_stones', 'low_bush', 'low_ruin'][d - 1], px, y, pz, turn, Math.min(1, k), c);
          else if (d === 1) this.put(edge ? (r < 0.6 ? 'bush' : 'snag') : r < 0.4 ? 'pine_a' : r < 0.65 ? 'pine_b' : r < (dry ? 0.7 : 0.86) ? 'oak' : 'snag', px, y, pz, turn, edge ? k * 0.8 : k, c);
          else if (d === 2) this.put(r < 0.55 ? 'boulder_a' : 'boulder_b', px, y, pz, turn, k * 0.95, c);
          else if (d === 3) this.put('bush', px, y, pz, turn, k, c);
          else this.put(r < 0.6 ? 'ruin_a' : 'ruin_b', x + 0.5, y, z + 0.5, (Math.floor(hash(x, z, 66) * 4) * Math.PI) / 2, 1, c);
          if (d === 1 || d === 3) this.nooks.push(new THREE.Vector3(px, y, pz));
        } else if (free && !g && r < (dry ? 0.55 : 0.3) * noise(x * 0.23, z * 0.23, 67) ** 1.5) this.put(dry && r < 0.2 ? 'low_hay' : 'low_tuft', px, y, pz, turn, k * 1.1, c);
      }
    // ——— за краем: лес на склонах сзади, верхушки из тумана спереди
    for (let z = l.lo; z < l.hi; z++)
      for (let x = l.lo; x < l.hi; x++) {
        if (l.inside(x, z) || l.ground(x, z) === 2) continue;
        const cx = x + 0.5 + (hash(x, z, 71) - 0.5) * 0.7,
          cz = z + 0.5 + (hash(x, z, 72) - 0.5) * 0.7,
          b = l.back(cx, cz),
          f = l.front(cx, cz),
          h = l.h(x, z),
          r = hash(x, z, 73),
          dense = noise(cx * 0.24, cz * 0.24, 74);
        if (l.toTrail(cx, cz) < 1.4 || level.gates.some(g => Math.hypot(cx - g.cell.x - 0.5, cz - g.cell.z - 0.5) < 3.6)) continue;
        if (f > 0 ? f > 5 || h > -2 : b > 5.5) {
          if (h > -2 && h <= 0 && f > 0 && f < 2.5 && r < 0.14) this.put(r < 0.07 ? 'boulder_a' : 'bush', cx, h * RISE, cz, r * 40, 0.8);
          continue;
        }
        if (r > dense * 0.55) continue;
        const v = hash(x, z, 75),
          k = 0.85 + hash(x, z, 76) * 0.35;
        this.put(f > 0 ? (v < 0.6 ? 'pine_b' : 'oak') : v < 0.34 ? 'pine_a' : v < 0.56 ? 'pine_c' : v < 0.74 ? 'pine_b' : v < 0.84 ? 'oak' : v < 0.92 ? 'boulder_a' : 'snag', cx, h * RISE - 0.04, cz, r * 60, k);
        if (v < 0.3) this.nooks.push(new THREE.Vector3(cx, h * RISE, cz));
      }
    for (const g of level.gates) this.gate(l, g);
    for (const [name, b] of this.batches) {
      if (!b.p.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      geo.setIndex(b.i);
      const m = (b.mesh = new THREE.Mesh(geo, this.ctx.mats.get(name as never)));
      m.name = 'decor-' + name;
      m.castShadow = name !== 'flame';
      m.receiveShadow = true;
      b.p = b.n = b.i = [];
      this.root.add(m);
    }
    for (const t of [...this.ctx.sim.state.towers, ...(this.ctx.sim.state.relays ?? [])]) this.free(t.cell);
  }
  /** На клетке строят: кусты и камни исчезают, кромка площадки остаётся. */
  free(cell: Cell) {
    const c = cell.z * this.size + cell.x,
      l = this.cells.get(c);
    if (!l) return;
    this.cells.delete(c);
    for (const { b, from, to } of l) {
      const a = b.mesh!.geometry.attributes.position as THREE.BufferAttribute;
      (a.array as Float32Array).fill(0, from * 3, to * 3);
      a.addUpdateRange(from * 3, (to - from) * 3);
      a.needsUpdate = true;
    }
    this.ctx.shadowsDirty();
  }
  private clear() {
    for (const b of this.batches.values()) b.mesh?.geometry.dispose();
    this.batches.clear();
    this.cells.clear();
    this.root.clear();
    this.fires = [];
    this.nooks = [];
  }
}
