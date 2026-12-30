// Призмы: светлый узел в месте излома и раздача по башням. Всё читается из состояния, поэтому верно и на паузе, и после загрузки.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Cell, Relay, State } from '../sim/schema';
import { RELAY_TOP, groundY } from '../core/layout';
import { clamp } from '../core/anim';
import type { Beams } from './beams';
import { MANA, MANA_DIM, MANA_HOT } from './colors';
import { DASH, DOTS, SKY } from './ribbons';
import { HALO, PRISM, SPARKLE, type Sprites } from './sprites';
import { IDLE, thick, type Wire } from './wire';
/** Больше призм с узлами не рисуем: столько мест в запасе. */
export const NODES = 16;
interface Node {
  /** Кому раздаст, пока луч ещё поворачивает: правила об этом говорят только после шага времени. */
  plan: number[] | null;
  /** Кому и как толсто раздавала в прошлом кадре: нужно, когда призмы уже нет. */
  last: number[];
  width: number[];
  phase: number;
  drip: number;
  /** 1 → 0 за первую секунду после постройки на темени: столб в полную силу. */
  young: number;
}
const TOP = new THREE.Vector3(),
  /** Столб уходит на столько вверх, дальше тает. */
  HIGH = 6;
/** Мана неба падает на темя: столб и кольца, которые слетают по нему и сжимаются на призме. */
export function skyfall(wire: Wire, sp: Sprites, p: THREE.Vector3, power: number, time: number) {
  TOP.set(p.x, p.y + HIGH, p.z);
  wire.line(TOP, p, MANA, 6 + Math.round(5 * power), SKY, power, time * 90);
  sp.floor = -9;
  for (let i = 0; i < 3; i++) {
    const u = (time * 0.55 + i / 3) % 1,
      size = Math.round(26 - 14 * u);
    sp.brush(HALO, u > 0.8 ? MANA_HOT : MANA, 1, size, size, 0, 0, true);
    sp.hold(p.x, p.y + 3.2 * (1 - u) * (1 - u), p.z, 0.3 + 0.7 * u);
  }
}
export class Prisms {
  private nodes = new Map<number, Node>();
  private at = new THREE.Vector3();
  /** Карта уже показана: новые призмы — свежая постройка, а не загрузка. */
  private seen = false;
  constructor(
    private ctx: Ctx,
    private wire: Wire,
    private sp: Sprites,
    private beams: Beams,
  ) {}
  reset() {
    this.nodes.clear();
    this.seen = false;
  }
  /** Башни или лучи изменились: пересчитать будущую раздачу. */
  replan() {
    for (const n of this.nodes.values()) n.plan = null;
  }
  update(dt: number, time: number, game: number, s: State) {
    const run = game > 0 ? game : dt * 0.3;
    for (const r of s.relays) {
      const p = this.ctx.entities.muzzle(r.id);
      if (!p) continue;
      let n = this.nodes.get(r.id);
      if (!n) this.nodes.set(r.id, (n = { plan: null, last: [], width: [], phase: 0, drip: 0, young: this.seen ? 1 : 0 }));
      let power = this.beams.into(r.id, s, false);
      if (r.crest && s.phase !== 'over') {
        // светит сама: сила столба — сколько маны сейчас берут башни
        let sum = 0;
        for (const f of r.feeds) sum += f.flow;
        const load = clamp(sum / this.ctx.sim.crest.gift, 0, 1);
        n.young = Math.max(0, n.young - dt);
        skyfall(this.wire, this.sp, p, Math.max(n.young, load * 0.45), time);
        power = Math.max(0.5, power) + load;
      }
      if (power >= 0) {
        // преломление: белая грань, разложенная на три цвета магии
        this.sp.floor = -9;
        this.sp.brush(PRISM, MANA, 1, power < IDLE ? 11 : 25 + 2 * Math.round(Math.min(3, power * 2)), 0, 0, 0, true);
        this.sp.hold(p.x, p.y, p.z, power < IDLE ? 0 : 1);
      }
      this.share(r, n, p, time, run, s);
    }
    this.seen = true;
  }
  private share(r: Relay, n: Node, p: THREE.Vector3, time: number, run: number, s: State) {
    n.last.length = n.width.length = 0;
    const own = r.crest && s.phase !== 'over';
    let aimed = own;
    for (const c of s.crystals) if (c.tower === r.id) aimed = true;
    if (!aimed) return;
    const lit = own || this.beams.into(r.id, s, true) >= 0;
    if (lit && r.feeds.length) {
      n.phase += run * 48;
      for (const f of r.feeds) {
        const b = this.ctx.entities.muzzle(f.tower);
        if (!b) continue;
        const flow = f.flow / this.ctx.sim.beam,
          w = thick(flow),
          of = this.lanes(r.id, f.tower, s);
        n.last.push(f.tower);
        n.width.push(w);
        if (flow < IDLE) this.wire.line(p, b, MANA_DIM, 1, DOTS, 0, time * 2, 6, of - 1, of);
        else {
          this.wire.beam(p, b, MANA, w, flow, n.phase, 0, of - 1, of);
          if ((n.drip += run * flow * 6) > 1) {
            n.drip = 0;
            this.sp.floor = -9;
            this.sp.brush(SPARKLE, MANA_HOT, 0.4, 2, 1, -1, 2, true);
            this.sp.put(b.x, b.y, b.z, Math.sin(n.phase), 0.5, Math.cos(n.phase));
          }
        }
      }
      return;
    }
    if (this.ctx.sim.state.phase === 'over') return;
    n.plan ??= this.ctx.sim.relayAt(r.cell).feeds;
    for (const id of n.plan) {
      const b = this.ctx.entities.muzzle(id);
      if (b) this.wire.line(p, b, MANA, 1, DASH, 0, time * 22);
    }
  }
  /** Сколько лучей на отрезке вместе с раздачей. */
  private lanes(relay: number, tower: number, s: State) {
    let of = 1;
    for (const c of s.crystals) if (c.tower === tower && c.via.at(-1) === relay) of++;
    return of;
  }
  /** Призмы не стало: её раздача рвётся. */
  gone(id: number, cell: Cell) {
    const n = this.nodes.get(id);
    if (!n) return;
    this.nodes.delete(id);
    const x = cell.x + 0.5,
      z = cell.z + 0.5;
    this.at.set(x, groundY(this.ctx.sim.level, x, z) + RELAY_TOP, z);
    for (let i = 0; i < n.last.length; i++) {
      const b = this.ctx.entities.muzzle(n.last[i]);
      if (b) this.wire.tear(this.at, b, MANA, Math.max(2, n.width[i]), 0, i + 3);
    }
  }
}
