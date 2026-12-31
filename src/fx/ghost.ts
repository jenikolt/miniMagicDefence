// Призрак луча: ломаная до постройки или пока луч в руке. Закрытый путь — красный и кончается у скалы.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { CRAG, type Cell } from '../sim/schema';
import { BACK, RELAY_TOP, at, groundY } from '../core/layout';
import { BAD, BAD_HOT, MANA_HOT } from './colors';
import { DASH } from './ribbons';
import { CROSS, HALO, PRISM, SPARKLE, type Sprites } from './sprites';
import { skyfall } from './prisms';
import type { Wire } from './wire';
const MAX = 8,
  /** Ближе к зрителю на столько: знак «закрыто» не прячется за самой скалой, на экране место то же. */
  NEAR = 4;
export class Ghost {
  private pts = Array.from({ length: MAX }, () => new THREE.Vector3());
  private n = 0;
  private ok = true;
  private stop = new THREE.Vector3();
  private drip = 0;
  constructor(
    private ctx: Ctx,
    private wire: Wire,
    private sp: Sprites,
    private rnd: () => number,
  ) {}
  show(path: readonly THREE.Vector3[] | null, ok = true) {
    this.n = path && path.length > 1 ? Math.min(MAX, path.length) : 0;
    this.ok = ok;
    for (let i = 0; i < this.n; i++) this.pts[i].copy(path![i === this.n - 1 ? path!.length - 1 : i]);
    if (this.n && !ok) this.block(this.pts[this.n - 2], this.pts[this.n - 1]);
  }
  private perch: Cell | null = null;
  private stand = new THREE.Vector3();
  private fed: number[] = [];
  /** Призма в руке над теменем: мана неба и пунктир к тем, кому достанется. */
  crest(cell: Cell | null) {
    if (cell && this.perch && cell.x === this.perch.x && cell.z === this.perch.z) return;
    this.perch = cell && { x: cell.x, z: cell.z };
    if (!cell) return;
    const x = cell.x + 0.5,
      z = cell.z + 0.5;
    this.fed = this.ctx.sim.relayAt(cell).feeds;
    this.stand.set(x, groundY(this.ctx.sim.level, x, z) + RELAY_TOP, z);
  }
  /** Где луч упирается в утёс: первая клетка высоты CRAG на нарисованной прямой. */
  private block(a: THREE.Vector3, b: THREE.Vector3) {
    const l = this.ctx.sim.level,
      c = l.castle,
      crag = (x: number, z: number) => at(l, l.layers.height, x, z) >= CRAG,
      n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 8) || 1;
    for (let i = 0; i <= n; i++)
      if (crag(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return void this.stop.lerpVectors(a, b, Math.max(0, i - 2) / n);
    // правила меряют от середины замка: прямая от кристалла могла пройти рядом со скалой — берём ту же долю пути
    const x0 = c.x + 0.5,
      z0 = c.z + 0.5,
      x1 = Math.floor(b.x) + 0.5,
      z1 = Math.floor(b.z) + 0.5;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        z = z0 + ((z1 - z0) * i) / n;
      if (!crag(x, z)) continue;
      const dx = b.x - a.x,
        dz = b.z - a.z,
        k = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1);
      return void this.stop.lerpVectors(a, b, Math.min(1, Math.max(0.05, k)));
    }
    this.stop.copy(b);
  }
  update(dt: number, time: number) {
    this.wire.aiming = !!this.perch || this.n > 0;
    if (this.perch) {
      skyfall(this.wire, this.sp, this.stand, 0.25, time);
      this.sp.brush(PRISM, MANA_HOT, 1, 25, 0, 0, 0, true);
      this.sp.hold(this.stand.x, this.stand.y, this.stand.z, 1);
      for (const id of this.fed) {
        const p = this.ctx.entities.muzzle(id);
        if (p) this.wire.line(this.stand, p, MANA_HOT, 2, DASH, 0, time * 26);
      }
    }
    if (!this.n) return;
    const { pts, sp } = this,
      last = this.n - 1,
      c = this.ok ? MANA_HOT : BAD_HOT;
    sp.floor = -9;
    for (let i = 0, s = 0; i < last; i++) {
      const b = !this.ok && i === last - 1 ? this.stop : pts[i + 1];
      this.wire.line(pts[i], b, c, i ? 2 : 3, DASH, 0, time * 26 - s);
      s += this.wire.px(pts[i], b);
      if (i) {
        sp.brush(PRISM, MANA_HOT, 1, 19, 0, 0, 0, true);
        sp.hold(pts[i].x, pts[i].y, pts[i].z, 1);
      }
    }
    const e = pts[last];
    if (this.ok) {
      sp.brush(HALO, MANA_HOT, 1, 26 + Math.sin(time * 6) * 2, 0, 0, 0, true);
      sp.hold(e.x, e.y - 0.15, e.z, 0.7);
      return;
    }
    // крест у скалы и пустой венец там, куда луч не дошёл
    const p = this.stop;
    sp.brush(CROSS, BAD_HOT, 1, 13, 0, 0, 0, true);
    sp.hold(p.x, p.y, p.z, 0);
    sp.brush(HALO, BAD_HOT, 1, 26, 0, 0, 0, true);
    sp.hold(e.x + BACK[0] * NEAR, e.y - 0.15 + BACK[1] * NEAR, e.z + BACK[2] * NEAR, 0.75);
    if ((this.drip += dt * (this.ctx.settings.calm ? 8 : 26)) < 1) return;
    this.drip = 0;
    const a = pts[last - 1],
      d = Math.hypot(a.x - p.x, a.z - p.z) || 1,
      { rnd } = this;
    sp.brush(SPARKLE, rnd() < 0.4 ? BAD_HOT : BAD, 0.5, 2, 1, 7, 0.5, true);
    sp.put(p.x + BACK[0] * NEAR, p.y + BACK[1] * NEAR, p.z + BACK[2] * NEAR, ((a.x - p.x) / d) * 1.4 + (rnd() - 0.5) * 2.4, 1 + rnd() * 1.6, ((a.z - p.z) / d) * 1.4 + (rnd() - 0.5) * 2.4);
  }
}
