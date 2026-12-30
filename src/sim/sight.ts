// Дорога луча: утёсы закрывают, ретрансляторы обводят. Считается от середины замка, для всех кристаллов одинаково.
import { CREST, RELAY } from './numbers';
import { CRAG, type Cell, type Level, type Relay, type Tower } from './schema';
export class Sight {
  /** Ретрансляторы, до которых мана доходит: путь к каждому, сам он в пути последний. */
  private net = new Map<number, number[]>();
  private relays: readonly Relay[] = [];
  private shade: Uint8Array | null = null;
  private crests = new Set<number>();
  constructor(readonly level: Level) {
    for (const h of level.hills) if (h.crest) this.crests.add(h.crest.z * level.size + h.crest.x);
  }
  /** Темя утёса: призма здесь выше всех скал. */
  crest(c: Cell) {
    return this.crests.has(c.z * this.level.size + c.x);
  }
  /** Свободна ли прямая между серединами клеток: ни одной клетки утёса на ней. */
  clear(a: Cell, b: Cell) {
    if (this.crest(a) || this.crest(b)) return true;
    const { size: S, layers } = this.level,
      dx = b.x - a.x,
      dz = b.z - a.z,
      n = Math.ceil(Math.hypot(dx, dz) * 4);
    for (let k = 1; k < n; k++) {
      const x = Math.floor(a.x + 0.5 + (dx * k) / n),
        z = Math.floor(a.z + 0.5 + (dz * k) / n);
      if (layers.height[z * S + x] >= CRAG) return false;
    }
    return true;
  }
  /** Сеть изменилась: пересчитать, кто из ретрансляторов связан с замком. */
  build(relays: readonly Relay[]) {
    this.relays = relays;
    this.shade = null;
    this.net.clear();
    let edge: Relay[] = [];
    for (const r of relays)
      if (this.clear(this.level.castle, r.cell)) {
        this.net.set(r.id, [r.id]);
        edge.push(r);
      }
    while (edge.length) {
      const next: Relay[] = [];
      for (const a of edge)
        for (const r of relays)
          if (!this.net.has(r.id) && this.near(a.cell, r.cell) && this.clear(a.cell, r.cell)) {
            this.net.set(r.id, [...this.net.get(a.id)!, r.id]);
            next.push(r);
          }
      edge = next;
    }
  }
  private near = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.z - b.z) <= (this.crest(a) ? CREST.reach : RELAY.reach);
  route(cell: Cell): number[] | null {
    if (this.clear(this.level.castle, cell)) return [];
    let best: number[] | null = null,
      low = Infinity;
    for (const r of this.relays) {
      const way = this.net.get(r.id);
      if (!way) continue;
      const d = way.length * 100 + Math.hypot(r.cell.x - cell.x, r.cell.z - cell.z);
      if (d >= low || (r.cell.x === cell.x && r.cell.z === cell.z) || !this.near(r.cell, cell) || !this.clear(r.cell, cell)) continue;
      low = d;
      best = way;
    }
    return best;
  }
  shadow() {
    if (this.shade) return this.shade;
    const { size: S, layers } = this.level,
      out = new Uint8Array(S * S);
    for (let z = 0; z < S; z++)
      for (let x = 0; x < S; x++) if (layers.height[z * S + x] < CRAG && !this.route({ x, z })) out[z * S + x] = 1;
    return (this.shade = out);
  }
  /** Башни, которым раздаёт ретранслятор на этой клетке: ближайшие видимые. Темя сперва берёт тех, кого не кормит другое темя. */
  feeds(cell: Cell, towers: readonly Tower[]) {
    const busy = new Set<number>(),
      take = (c: Cell) => {
        const crest = this.crest(c);
        return towers
          .filter(t => this.near(c, t.cell) && this.clear(c, t.cell))
          .sort(
            (a, b) =>
              (crest ? +busy.has(a.id) - +busy.has(b.id) : 0) ||
              Math.hypot(a.cell.x - c.x, a.cell.z - c.z) - Math.hypot(b.cell.x - c.x, b.cell.z - c.z) ||
              a.id - b.id,
          )
          .slice(0, crest ? CREST.split : RELAY.split)
          .map(t => t.id);
      };
    if (this.crest(cell))
      for (const r of this.relays) {
        if (r.cell.x === cell.x && r.cell.z === cell.z) break;
        if (r.crest) for (const id of take(r.cell)) busy.add(id);
      }
    return take(cell);
  }
  /** Сколько строительных клеток выйдет из тени, если поставить здесь ретранслятор. */
  lights(cell: Cell) {
    if (!this.route(cell)) return 0;
    const S = this.level.size,
      sh = this.shadow(),
      R = this.crest(cell) ? CREST.reach : RELAY.reach;
    let n = 0;
    for (let z = Math.max(0, cell.z - R); z <= Math.min(S - 1, cell.z + R); z++)
      for (let x = Math.max(0, cell.x - R); x <= Math.min(S - 1, cell.x + R); x++) {
        const i = z * S + x;
        if (sh[i] && this.level.layers.build[i] && this.near(cell, { x, z }) && this.clear(cell, { x, z })) n++;
      }
    return n;
  }
}
