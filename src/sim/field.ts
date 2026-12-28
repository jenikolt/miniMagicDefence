// Поле направлений: от каждой клетки — следующая клетка на пути к замку. Считается от замка один раз после постройки или поломки в поле.
import { CASTLE, type Cell, type Level } from './schema';
const RING = (CASTLE >> 1) + 1;
/** Цена башни в поле, в единицах moveCost: крюк клеток в десять ещё выгоднее, чем ломать. */
const TOWER_COST = 30;
const DX = [1, -1, 0, 0, 1, 1, -1, -1],
  DZ = [0, 0, 1, -1, 1, -1, 1, -1];

export class Field {
  /** Расстояние до замка (в ценах пути), Infinity — не дойти. */
  readonly dist: Float32Array;
  /** Следующая клетка; −1 — уже у стены или пути нет. */
  readonly next: Int16Array;
  /** Дальняя клетка, до которой можно идти по прямой. */
  readonly aim: Int16Array;
  /** Башня в самой клетке и башня по соседству (id, 0 — нет). */
  readonly tower: Int32Array;
  readonly near: Int32Array;
  readonly open: Uint8Array;
  private cost: Float32Array;
  constructor(readonly level: Level) {
    const n = level.size * level.size;
    this.dist = new Float32Array(n);
    this.next = new Int16Array(n);
    this.aim = new Int16Array(n);
    this.tower = new Int32Array(n);
    this.near = new Int32Array(n);
    this.open = new Uint8Array(n);
    this.cost = new Float32Array(n);
    const { moveCost } = level.layers,
      S = level.size;
    for (let z = 0; z < S; z++)
      for (let x = 0; x < S; x++) {
        const i = z * S + x;
        if (moveCost[i] === 255) continue;
        this.open[i] = 1;
        let edge = 0;
        for (let d = 0; d < 8; d++) {
          const a = x + DX[d],
            b = z + DZ[d];
          if (a >= 0 && b >= 0 && a < S && b < S && moveCost[b * S + a] === 255) edge = 1;
        }
        this.cost[i] = moveCost[i] + edge; // вдоль самого обрыва идут неохотно
      }
  }
  build(towers: readonly { id: number; cell: Cell; hill: boolean }[]) {
    const S = this.level.size,
      { x: cx, z: cz } = this.level.castle,
      { dist, next, aim, tower, near, open, cost } = this;
    dist.fill(Infinity);
    next.fill(-1);
    tower.fill(0);
    near.fill(0);
    for (const t of towers) {
      if (t.hill) continue;
      tower[t.cell.z * S + t.cell.x] = t.id;
      for (let z = t.cell.z - 1; z <= t.cell.z + 1; z++)
        for (let x = t.cell.x - 1; x <= t.cell.x + 1; x++) if (x >= 0 && z >= 0 && x < S && z < S) near[z * S + x] = t.id;
    }
    // куча пар «расстояние, клетка»
    const hk: number[] = [],
      hv: number[] = [],
      push = (k: number, v: number) => {
        let i = hk.length;
        hk.push(k);
        hv.push(v);
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (hk[p] <= k) break;
          hk[i] = hk[p];
          hv[i] = hv[p];
          i = p;
        }
        hk[i] = k;
        hv[i] = v;
      };
    for (let z = cz - RING; z <= cz + RING; z++)
      for (let x = cx - RING; x <= cx + RING; x++) {
        const i = z * S + x;
        if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== RING || !open[i]) continue;
        dist[i] = 0;
        push(0, i);
      }
    while (hk.length) {
      const k = hk[0],
        v = hv[0],
        lk = hk.pop()!,
        lv = hv.pop()!,
        n = hk.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && hk[c + 1] < hk[c]) c++;
          if (hk[c] >= lk) break;
          hk[i] = hk[c];
          hv[i] = hv[c];
          i = c;
        }
        hk[i] = lk;
        hv[i] = lv;
      }
      if (k > dist[v]) continue;
      const x = v % S,
        z = (v / S) | 0,
        here = cost[v] + (tower[v] ? TOWER_COST : 0);
      for (let d = 0; d < 8; d++) {
        const a = x + DX[d],
          b = z + DZ[d];
        if (a < 0 || b < 0 || a >= S || b >= S) continue;
        const u = b * S + a;
        if (!open[u]) continue;
        // углы не срезаем
        if (d > 3 && (!this.free(z * S + a) || !this.free(b * S + x))) continue;
        const w = dist[v] + ((here + cost[u] + (tower[u] ? TOWER_COST : 0)) / 2) * (d > 3 ? 1.414 : 1);
        if (w < dist[u] - 1e-4) {
          dist[u] = w;
          next[u] = v;
          push(dist[u], u);
        }
      }
    }
    // взгляд вперёд: шаг не по клеткам, а по прямой, пока она свободна
    for (let i = 0; i < next.length; i++) {
      let to = next[i];
      if (to >= 0 && !tower[to])
        for (let k = 0; k < 5; k++) {
          const n = next[to];
          if (n < 0 || !this.clear(i, n)) break;
          to = n;
        }
      aim[i] = to;
    }
  }
  private free(i: number) {
    return this.open[i] === 1 && !this.tower[i];
  }
  private clear(a: number, b: number) {
    const S = this.level.size,
      ax = (a % S) + 0.5,
      az = ((a / S) | 0) + 0.5,
      dx = (b % S) + 0.5 - ax,
      dz = ((b / S) | 0) + 0.5 - az,
      n = Math.ceil(Math.hypot(dx, dz) * 3),
      l = Math.hypot(dx, dz) || 1,
      px = (-dz / l) * 0.35,
      pz = (dx / l) * 0.35;
    for (let k = 1; k <= n; k++) {
      const x = ax + (dx * k) / n,
        z = az + (dz * k) / n;
      if (!this.free(((z + pz) | 0) * S + ((x + px) | 0)) || !this.free(((z - pz) | 0) * S + ((x - px) | 0))) return false;
    }
    return true;
  }
  /** Клетка точки; −1 — за картой. */
  cell(x: number, z: number) {
    const S = this.level.size;
    return x < 0 || z < 0 || x >= S || z >= S ? -1 : (z | 0) * S + (x | 0);
  }
  /** Можно ли стоять в точке. */
  stand(x: number, z: number) {
    const i = this.cell(x, z);
    return i >= 0 && this.open[i] === 1 && !this.tower[i];
  }
}
