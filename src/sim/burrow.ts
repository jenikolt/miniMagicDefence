// Подземные ходы: гранит (layers.rock — утёсы и высокие холмы) не прокопать, остальное холмам не мешает. Путь к каждой цели считается один раз на карту.
import { CASTLE, type Cell, type Level } from './schema';
const DX = [1, -1, 0, 0, 1, 1, -1, -1],
  DZ = [0, 0, 1, -1, 1, -1, 1, -1];
export class Burrow {
  private ways = new Map<number, Int16Array>();
  /** Замок улетел: подвала больше нет, копать можно везде. */
  private hollow = false;
  constructor(private level: Level) {}
  free() {
    this.hollow = true;
    this.ways.clear();
  }
  /** Можно ли здесь копать: не гранит, не подвал замка, не дно реки. */
  open(x: number, z: number) {
    const { size: S, castle: c, layers } = this.level;
    return (
      x >= 0 && z >= 0 && x < S && z < S && !layers.rock[z * S + x] && (this.hollow || Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) > CASTLE >> 1)
    );
  }
  /** Следующая клетка на пути из (x, z) к goal; −1 — дошёл или пути нет. */
  next(goal: Cell, x: number, z: number) {
    const S = this.level.size,
      key = goal.z * S + goal.x;
    let way = this.ways.get(key);
    if (!way) {
      way = new Int16Array(S * S).fill(-1);
      const dist = new Float32Array(S * S).fill(Infinity),
        // волна по расстоянию: карта мала, очередь с досылкой дешевле кучи
        line = [key];
      dist[key] = 0;
      for (let i = 0; i < line.length; i++) {
        const v = line[i],
          vx = v % S,
          vz = (v / S) | 0;
        for (let d = 0; d < 8; d++) {
          const a = vx + DX[d],
            b = vz + DZ[d];
          if (!this.open(a, b) || (d > 3 && (!this.open(a, vz) || !this.open(vx, b)))) continue;
          const u = b * S + a,
            w = dist[v] + (d > 3 ? 1.414 : 1);
          if (w < dist[u] - 1e-3) {
            dist[u] = w;
            way[u] = v;
            line.push(u);
          }
        }
      }
      this.ways.set(key, way);
    }
    return x < 0 || z < 0 || x >= S || z >= S ? -1 : way[(z | 0) * S + (x | 0)];
  }
  /** Доберётся ли сюда землекоп из точки. */
  leads(goal: Cell, x: number, z: number) {
    return this.open(goal.x, goal.z) && (this.next(goal, x, z) >= 0 || ((x | 0) === goal.x && (z | 0) === goal.z));
  }
}
