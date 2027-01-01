// Поле направлений: от каждой клетки — следующая клетка на пути к замку. Считается от замка один раз после постройки или поломки в поле. Сам счёт — в ядре WebAssembly (paths.ts).
import { spread } from './paths';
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
  readonly cost: Float32Array;
  readonly size: number;
  constructor(readonly level: Level) {
    const n = level.size * level.size;
    this.size = level.size;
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
  /** Только посчитать дороги к данным клеткам: замок летит, стен у него нет. */
  chase(seeds: readonly number[], from: readonly number[]) {
    spread(this, seeds, TOWER_COST, true, from);
  }
  /** walls — вести к стенам замка на земле; без него — только расставить башни. look — считать ли взгляд вперёд (aim): он нужен только идущим врагам, а не разметке дорог. */
  build(towers: readonly { id: number; cell: Cell; hill: boolean }[], look = true, walls = true) {
    const S = this.level.size,
      { x: cx, z: cz } = this.level.castle,
      { tower, near, open } = this;
    tower.fill(0);
    near.fill(0);
    for (const t of towers) {
      if (t.hill) continue;
      tower[t.cell.z * S + t.cell.x] = t.id;
      for (let z = t.cell.z - 1; z <= t.cell.z + 1; z++)
        for (let x = t.cell.x - 1; x <= t.cell.x + 1; x++) if (x >= 0 && z >= 0 && x < S && z < S) near[z * S + x] = t.id;
    }
    if (!walls) return;
    const seeds: number[] = [];
    for (let z = cz - RING; z <= cz + RING; z++)
      for (let x = cx - RING; x <= cx + RING; x++) if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) === RING && open[z * S + x]) seeds.push(z * S + x);
    spread(this, seeds, TOWER_COST, look);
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
