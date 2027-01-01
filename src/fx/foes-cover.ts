// Кто заслоняет место от зрителя: холмы, утёсы, замок, башни. У закрытого следа поверх преграды виден только контур.
import type { Ctx } from '../core/types';
import { CASTLE, CRAG } from '../sim/schema';
import { BACK, CRAG_TOP, RELAY_TOP, RISE, TOWER_TOP } from '../core/layout';
/** Стены замка и донжон, единицы высоты. */
const WALL = 2.6,
  KEEP = 4.4,
  STEP = 0.35,
  FAR = 9;
export class Cover {
  private roof = new Float32Array(0);
  private size = 0;
  constructor(private ctx: Ctx) {}
  /** Новая карта или постройки изменились. */
  build() {
    const { level, state } = this.ctx.sim,
      { size: S, castle: c, hills } = level,
      h = level.layers.height;
    if (this.roof.length !== S * S) this.roof = new Float32Array(S * S);
    this.size = S;
    for (let i = 0; i < h.length; i++) this.roof[i] = h[i] >= CRAG ? CRAG_TOP : h[i] * RISE;
    for (const q of hills) if (q.crest) this.roof[q.crest.z * S + q.crest.x] = CRAG * RISE;
    const R = CASTLE >> 1;
    if (state.roam?.since == null)
      for (let z = -R; z <= R; z++)
        for (let x = -R; x <= R; x++) this.roof[(c.z + z) * S + c.x + x] = Math.max(Math.abs(x), Math.abs(z)) < 2 ? KEEP : WALL;
    for (const t of state.towers) this.roof[t.cell.z * S + t.cell.x] += TOWER_TOP[t.kind];
    for (const r of state.relays) this.roof[r.cell.z * S + r.cell.x] += RELAY_TOP;
  }
  hides(x: number, y: number, z: number) {
    const S = this.size;
    for (let s = STEP * 2; s < FAR; s += STEP) {
      const px = Math.floor(x + BACK[0] * s),
        pz = Math.floor(z + BACK[2] * s);
      if (px < 0 || pz < 0 || px >= S || pz >= S) return false;
      if (this.roof[pz * S + px] > y + BACK[1] * s) return true;
    }
    return false;
  }
}
