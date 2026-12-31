// Лучи маны: главный прибор игры. Читают состояние правил, а не события, поэтому верны и после загрузки, и на паузе.
// Луч — ломаная: кристалл, призмы из crystal.via, цель. Узел 0 — кристалл, у остальных узлов номер башни или призмы.
import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { STEP, type Crystal, type Enemy, type State, type Tower } from '../sim/schema';
import { MAX_CRYSTALS } from '../core/layout';
import { LEECH, TIDE, TURN } from '../sim/numbers';
import { clamp, damp, ease, lerp } from '../core/anim';
import { DRY, MANA, MANA_DIM, MANA_HOT, TINT } from './colors';
import { DASH, DOTS } from './ribbons';
import { HALO, SPARKLE, STAR, type Sprites } from './sprites';
import { IDLE, thick, type Wire } from './wire';

/** Узлов в ломаной не больше. */
const KNOTS = 8,
  /** Луч сам сменил дорогу (сеть призм изменилась): столько секунд перетекает. */
  SOFT = 0.35,
  /** Отрезков в секунду гаснет при падении замка. */
  FADE = 7;
interface Ray {
  /** Что нарисовано: узлы и их номера; −1 — конец ещё в пути. n = 1 — луча нет. */
  pos: THREE.Vector3[];
  ids: number[];
  n: number;
  /** Куда приказано. */
  goal: THREE.Vector3[];
  want: number[];
  m: number;
  /** Узел, вокруг которого луч поворачивает, и место, откуда. */
  pivot: number;
  from: THREE.Vector3;
  /** Полное время поворота и остаток тихой смены дороги. */
  turn: number;
  soft: number;
  /** До какого узла луч уже дошёл: там вспыхивает звезда. */
  reach: number;
  /** 0..1 — выпущен ли луч. */
  out: number;
  /** Сколько отрезков от замка уже погасло. */
  lost: number;
  flow: number;
  phase: number;
  drip: number;
  /** Погашен Змеем: ждёт, пока кристалл оживёт. */
  mute: boolean;
}
const knots = () => Array.from({ length: KNOTS }, () => new THREE.Vector3());
export class Beams {
  private rays: Ray[] = Array.from({ length: MAX_CRYSTALS }, () => ({
    pos: knots(), ids: Array(KNOTS).fill(-1), n: 1, goal: knots(), want: Array(KNOTS).fill(-1), m: 1,
    pivot: 0, from: new THREE.Vector3(), turn: 0.6, soft: 0, reach: 0, out: 0, lost: 0, flow: 0, phase: 0, drip: 0, mute: false,
  }));
  private tip = new THREE.Vector3();
  private tail = new THREE.Vector3();
  private bit = new THREE.Vector3();
  /** Где луч кристалла пьют: место на ломаной в отрезках (99 — не пьют) и какая доля уходит. */
  private bite = new Float32Array(MAX_CRYSTALS).fill(99);
  private sip = new Float32Array(MAX_CRYSTALS);
  /** Сколько лучей погашено при падении замка. */
  dark = 0;
  constructor(
    private ctx: Ctx,
    private wire: Wire,
    private sp: Sprites,
  ) {}
  reset() {
    this.dark = 0;
    for (const r of this.rays) {
      r.n = r.m = 1;
      r.out = r.flow = r.lost = r.soft = r.reach = 0;
      r.mute = false;
    }
    // продолжение партии: лучи уже светят, разворачивать их заново не нужно
    for (const c of this.ctx.sim.state.crystals) {
      const r = this.rays[c.id];
      if (!r || c.tower === null || c.turning > 0) continue;
      const m = this.aim(r, c);
      if (m < 2) continue;
      r.n = r.m = m;
      r.reach = m - 1;
      r.pivot = m - 1;
      r.out = 1;
      r.flow = c.flow / this.ctx.sim.beam;
      for (let i = 0; i < m; i++) {
        r.want[i] = r.ids[i] = this.id(c, i);
        r.pos[i].copy(r.goal[i]);
      }
    }
  }
  /** Замок пал давно: лучей нет. */
  off() {
    this.dark = MAX_CRYSTALS;
    for (const r of this.rays) r.lost = KNOTS;
  }
  update(dt: number, time: number, game: number, s: State) {
    // бег искр виден и на паузе, но медленный: направление — это сведения, а не бой
    // прилив читается из состояния: последнюю секунду спадает
    this.wire.swell = s.phase === 'over' ? 0 : clamp(s.tide, 0, 1);
    const run = (game > 0 ? game : dt * 0.3) * (1 + 0.8 * this.wire.swell);
    this.wire.begin();
    this.wire.plan = s.phase === 'calm' || this.wire.aiming || this.ctx.run.paused;
    this.bites(s);
    for (const c of s.crystals) this.ray(c, dt, time, run, s);
    for (const t of s.towers) this.crown(t);
  }
  /** Сколько маны в секунду (в долях луча) входит в призму; −1 — ни один луч до неё не доходит. target — считать только наведённые на неё. */
  into(relay: number, s: State, target: boolean) {
    let sum = -1;
    for (const c of s.crystals) {
      const r = this.rays[c.id];
      if (!r || c.turning > 0) continue;
      for (let i = 1; i < r.n; i++)
        if (r.ids[i] === relay && r.lost < i && (!target || i === r.n - 1)) sum = Math.max(0, sum) + r.flow * this.keep(i - 1);
    }
    return sum;
  }
  /** Точка на нарисованном луче, из которой пьёт пожиратель. */
  tap(e: Enemy, out: THREE.Vector3) {
    return this.where(e, out) >= 0;
  }
  /** Ближайшее к врагу место ломаной, в отрезках; −1 — луча нет. */
  private where(e: Enemy, out: THREE.Vector3) {
    const r = e.beam === null ? undefined : this.rays[e.beam];
    // пьёт тот, кого видно: вольный строй сдвигает фигуру от места по правилам
    const f = this.ctx.entities.enemy(e.id) ?? e;
    let best = -1,
      low = 1e9;
    if (r)
      for (let i = 0; i < r.n - 1; i++) {
        const a = r.pos[i],
          b = r.pos[i + 1],
          dx = b.x - a.x,
          dz = b.z - a.z,
          t = clamp(((f.x - a.x) * dx + (f.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1),
          d = Math.hypot(a.x + dx * t - f.x, a.z + dz * t - f.z);
        if (d >= low) continue;
        low = d;
        best = i + t;
        out.lerpVectors(a, b, t);
      }
    return best;
  }
  private bites(s: State) {
    this.bite.fill(99);
    this.sip.fill(0);
    const full = this.ctx.sim.beam * (s.tide > 0 ? TIDE.k : 1);
    for (const e of s.enemies) {
      if (e.prey !== 'beam' || e.beam === null || e.beam >= MAX_CRYSTALS) continue;
      const at = this.where(e, this.tip);
      if (at < 0) continue;
      this.bite[e.beam] = Math.min(this.bite[e.beam], at);
      this.sip[e.beam] = Math.min(1, this.sip[e.beam] + LEECH.drink / full);
    }
  }
  /** Доля маны после hops призм. */
  private keep(hops: number) {
    return Math.pow(1 - this.ctx.sim.relay.loss, hops);
  }
  /** Номер узла i на пути кристалла. */
  private id(c: Crystal, i: number) {
    return i === 0 ? -2 : i <= c.via.length ? c.via[i - 1] : c.tower!;
  }
  /** Поставить узлы goal; вернуть их число, 1 — цели нет. */
  private aim(r: Ray, c: Crystal) {
    const a = this.ctx.entities.crystal(c.id);
    if (a) r.goal[0].copy(a);
    if (!a || c.tower === null) return 1;
    const m = Math.min(KNOTS, c.via.length + 2);
    for (let i = 1; i < m; i++) {
      const p = this.ctx.entities.muzzle(i === m - 1 ? c.tower : c.via[i - 1]);
      if (!p) return 1;
      r.goal[i].copy(p);
    }
    return m;
  }
  private ray(c: Crystal, dt: number, time: number, run: number, s: State) {
    const r = this.rays[c.id];
    if (!r || !this.ctx.entities.crystal(c.id)) return;
    if (c.id < this.dark) {
      // замок пал: луч гаснет от кристалла к башне, отрезок за отрезком
      r.lost = Math.min(KNOTS, r.lost + dt * FADE);
      if (r.lost < r.n - 1) this.draw(r, r.lost, r.n - 1, c, s, 0);
      return;
    }
    const m = this.aim(r, c);
    r.pos[0].copy(r.goal[0]);
    if (m < 2) {
      r.m = 1;
      r.flow = 0;
      r.out = Math.max(0, r.out - dt * 5);
      if (r.out <= 0) r.n = 1;
      this.thread(r, (r.n - 1) * r.out, 0.2);
      return;
    }
    let same = m === r.m;
    for (let i = 1; i < m && same; i++) same = r.want[i] === this.id(c, i);
    if (!same) {
      this.turn(r, c, m);
      r.mute = false;
    }
    r.out = Math.min(1, r.out + dt * 8);
    const left = Math.max(0, c.turning - this.ctx.alpha * STEP),
      moving = left > 0;
    // Змей погасил кристалл: он никуда не поворачивает, до башни тянутся только серые обрывки
    r.mute = moving && (r.mute || left > TURN + 0.05);
    if (r.mute) {
      r.n = m;
      r.pivot = r.reach = m - 1;
      r.soft = r.flow = 0;
      for (let i = 0; i < m; i++) {
        r.pos[i].copy(r.goal[i]);
        r.ids[i] = r.want[i];
      }
      for (let i = 0; i < m - 1; i++) this.wire.line(r.pos[i], r.pos[i + 1], DRY, 1, DOTS, 0, -time * 3, 11);
      return;
    }
    if (!moving && r.soft > 0) r.soft = Math.max(0, r.soft - dt);
    const k = moving ? 1 - left / r.turn : 1 - r.soft / SOFT;
    if (k < 1 && r.pivot < m - 1) {
      this.swing(r, clamp(k, 0, 1));
      r.flow = damp(r.flow, 0.12, 9, dt);
      r.phase += run * 40;
      // куда приказано: пунктир по всей ломаной виден сразу, даже если правила стоят
      for (let i = r.pivot, at = 0; i < m - 1; at += this.wire.px(r.goal[i], r.goal[i + 1]), i++) this.wire.line(r.goal[i], r.goal[i + 1], MANA, 1, DASH, 0, time * 22 - at);
      this.thread(r, r.n - 1, 0.35, 2);
      if ((r.drip += run * 30) > 1) {
        const e = r.pos[r.n - 1];
        r.drip = 0;
        this.sp.floor = -9;
        this.sp.brush(SPARKLE, MANA, 0.35, 2, 1, 3, 1, true);
        this.sp.put(e.x, e.y, e.z, Math.sin(time * 50) * 0.6, 0.4, Math.cos(time * 37) * 0.6);
      }
      return;
    }
    r.n = m;
    for (let i = 0; i < m; i++) {
      r.pos[i].copy(r.goal[i]);
      r.ids[i] = r.want[i];
    }
    while (r.reach < m - 1) this.hit(r.pos[++r.reach]);
    r.flow = damp(r.flow, clamp(c.flow / this.ctx.sim.beam, 0, 2.2), 9, dt);
    let t: Tower | null = null;
    for (const q of s.towers) if (q.id === c.tower) t = q;
    if (r.flow < IDLE) {
      // полная башня — тихая нить; пустая без потока — редкие тусклые обрывки
      const full = !t || t.mana > t.maxMana * 0.9;
      for (let i = 0; i < m - 1; i++) {
        if (full) this.wire.thread(r.pos[i], r.pos[i + 1], MANA_DIM, time * 2, 6);
        else this.wire.line(r.pos[i], r.pos[i + 1], DRY, 1, DOTS, 0, time * 5, 13);
      }
      return;
    }
    const boost = t ? clamp(t.boost, 0, 1) : 0,
      b = r.pos[m - 1];
    r.phase += run * (26 + 44 * Math.min(1.2, r.flow) + 26 * boost);
    this.draw(r, 0, m - 1, c, s, boost);
    if ((r.drip += run * Math.min(1.2, r.flow) * (7 + boost * 6)) > 1) {
      r.drip = 0;
      const q = r.phase * 1.7;
      this.sp.floor = -9;
      this.sp.brush(SPARKLE, MANA_HOT, 0.4, 2, 1, -1, 2, true);
      this.sp.put(b.x, b.y, b.z, Math.sin(q) * 1.1, 0.5, Math.cos(q) * 1.1);
    }
  }
  /** Светящаяся ломаная от h0 до h1 в отрезках. После каждой призмы луч тоньше и тусклее на потерянное. */
  private draw(r: Ray, h0: number, h1: number, c: Crystal, s: State, boost: number) {
    const bite = this.bite[c.id],
      rest = 1 - this.sip[c.id];
    let w = 99,
      at = 0;
    for (let i = 0; i < r.n - 1; i++) {
      const f = r.flow * this.keep(i);
      // пятнадцать процентов на глаз не видны, поэтому ступень вниз — не меньше пикселя
      w = Math.max(1, Math.min(thick(f), w - 1));
      const len = this.wire.px(r.pos[i], r.pos[i + 1]);
      if (i + 1 > h0 && i < h1) {
        const a = h0 > i ? this.tail.lerpVectors(r.pos[i], r.pos[i + 1], h0 - i) : r.pos[i],
          b = h1 < i + 1 ? this.tip.lerpVectors(r.pos[i], r.pos[i + 1], h1 - i) : r.pos[i + 1];
        this.lane(c, i, s);
        // за пожирателем луч худой и тусклый: видно, где и сколько выпили
        const thin = Math.max(1, Math.min(w - 2, thick(f * rest)));
        if (bite >= i + 1) this.wire.beam(a, b, MANA, w, f, r.phase - at, boost, this.k, this.of);
        else if (bite <= i) this.wire.beam(a, b, MANA, thin, -f * rest - 0.01, r.phase - at, 0, this.k, this.of);
        else {
          this.bit.lerpVectors(r.pos[i], r.pos[i + 1], bite - i);
          this.wire.beam(a, this.bit, MANA, w, f, r.phase - at, boost, this.k, this.of, 2);
          this.wire.beam(this.bit, b, MANA, thin, -f * rest - 0.01, r.phase - at - len * (bite - i), 0, this.k, this.of, 1);
        }
      }
      at += len;
    }
  }
  private k = 0;
  private of = 1;
  /** Место луча среди тех, кто идёт по тому же отрезку между призмами. */
  private lane(c: Crystal, i: number, s: State) {
    this.k = 0;
    this.of = 1;
    if (!i) return;
    const a = this.id(c, i),
      b = this.id(c, i + 1);
    for (const q of s.crystals) {
      if (q === c || q.tower === null) continue;
      for (let j = 1; j <= q.via.length; j++)
        if (this.id(q, j) === a && this.id(q, j + 1) === b) {
          this.of++;
          if (q.id < c.id) this.k++;
        }
    }
    // той же дорогой идёт и раздача призмы
    for (const p of s.relays) if (p.id === a) for (const f of p.feeds) if (f.tower === b) this.of++;
  }
  /** Тусклая ломаная до h отрезков: луч тянется или убирается. */
  private thread(r: Ray, h: number, flow: number, w = 1) {
    for (let i = 0, at = 0; i < h; at += this.wire.px(r.pos[i], r.pos[i + 1]), i++)
      this.wire.beam(r.pos[i], h < i + 1 ? this.tip.lerpVectors(r.pos[i], r.pos[i + 1], h - i) : r.pos[i + 1], w > 1 ? MANA : MANA_DIM, w, flow, r.phase - at, 0, 0, 1);
  }
  /** Новый приказ: общая часть дороги остаётся, остальное поворачивает вокруг последнего общего узла. */
  private turn(r: Ray, c: Crystal, m: number) {
    if (r.out < 0.1) r.n = 1;
    let d = 1;
    while (d < m && d < r.n && r.ids[d] === this.id(c, d)) d++;
    r.from.copy(r.pos[d < r.n ? d : d - 1]);
    r.pivot = d - 1;
    r.reach = d - 1;
    r.turn = Math.max(c.turning, 0.05);
    r.soft = c.turning > 0 ? 0 : SOFT;
    r.m = m;
    for (let i = 0; i < m; i++) r.want[i] = this.id(c, i);
  }
  /** Сначала первый новый отрезок доходит дугой до своего узла, потом луч пробегает остальные призмы. */
  private swing(r: Ray, k: number) {
    const p = r.pivot,
      more = r.m - 2 - p,
      S = more > 0 ? 0.62 : 1;
    for (let i = 1; i <= p; i++) r.pos[i].copy(r.goal[i]);
    if (k < S) {
      this.arc(r.goal[p], r.from, r.goal[p + 1], ease.io(k / S), r.pos[p + 1]);
      r.ids[p + 1] = -1;
      r.n = p + 2;
      return;
    }
    const e = Math.min(more - 1e-3, ((k - S) / (1 - S)) * more),
      full = Math.floor(e),
      last = p + 1 + full;
    for (let i = p + 1; i <= last; i++) {
      r.pos[i].copy(r.goal[i]);
      r.ids[i] = r.want[i];
    }
    while (r.reach < last) this.hit(r.pos[++r.reach]);
    r.pos[last + 1].lerpVectors(r.goal[last], r.goal[last + 1], e - full);
    r.ids[last + 1] = -1;
    r.n = last + 2;
  }
  /** Конец луча идёт дугой вокруг узла a, а не сквозь замок. */
  private arc(a: THREE.Vector3, from: THREE.Vector3, b: THREE.Vector3, k: number, out: THREE.Vector3) {
    const x0 = from.x - a.x,
      z0 = from.z - a.z,
      x1 = b.x - a.x,
      z1 = b.z - a.z,
      r0 = Math.hypot(x0, z0),
      a1 = Math.atan2(x1, z1),
      a0 = r0 < 0.3 ? a1 : Math.atan2(x0, z0);
    let d = a1 - a0;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    const q = a0 + d * k,
      R = lerp(r0, Math.hypot(x1, z1), k);
    out.set(a.x + Math.sin(q) * R, lerp(from.y, b.y, k), a.z + Math.cos(q) * R);
  }
  private hit(b: THREE.Vector3) {
    this.sp.floor = -9;
    this.sp.brush(STAR, MANA_HOT, 0.16, 15, 5, 0, 0, true);
    this.sp.put(b.x, b.y, b.z, 0, 0, 0);
    this.sp.brush(SPARKLE, MANA, 0.45, 2, 1, 4, 2, true);
    for (let i = 0; i < 8; i++) this.sp.put(b.x, b.y, b.z, Math.sin(i * 0.785) * 2.2, 1.2, Math.cos(i * 0.785) * 2.2);
  }
  /** Призмы не стало: рвутся все лучи, что шли через неё. */
  broken(relay: number) {
    for (let i = 0; i < this.rays.length; i++) if (this.rays[i].ids.indexOf(relay, 1) > 0) this.cut(i, relay);
  }
  /** Луч рвётся: от места разрыва догорает в обе стороны. Дальше он вырастет из кристалла заново. */
  cut(crystal: number, relay = -3) {
    const r = this.rays[crystal];
    if (!r || r.n < 2 || r.out < 0.1) return;
    let at = r.n - 1;
    for (let i = 1; i < r.n; i++) if (r.ids[i] === relay) at = i;
    if (relay !== -3 && r.ids[at] !== relay) return; // номер остался от прежней дороги
    for (let i = 0; i < r.n - 1; i++) {
      const a = r.pos[i],
        b = r.pos[i + 1],
        n = Math.min(12, Math.ceil(this.wire.px(a, b) / 14));
      this.wire.tear(a, b, MANA, thick(Math.max(0.35, r.flow)), i < at ? 1 : 0, crystal * 7 + i);
      this.sp.floor = -9;
      this.sp.brush(SPARKLE, MANA, 0.75, 2, 1, 6, 0.5, true);
      for (let j = 0; j < n; j++) {
        this.tip.lerpVectors(a, b, (j + 0.5) / n);
        const far = i < at ? 1 - j / n : j / n;
        this.sp.put(this.tip.x, this.tip.y, this.tip.z, Math.sin(j * 2.4) * 0.6, 0.9, Math.cos(j * 2.4) * 0.6, far * 0.3);
      }
    }
    r.n = r.m = 1;
    r.out = r.flow = r.reach = 0;
    r.ids.fill(-1);
  }
  /** Два луча: вокруг вершины вращается двойной венец. */
  private crown(t: Tower) {
    if (t.boost < 0.05) return;
    const m = this.ctx.entities.muzzle(t.id);
    if (!m) return;
    const k = Math.min(1, t.boost);
    this.sp.brush(HALO, MANA_HOT, 1, 38 + 14 * k, 0, 0, 0, true);
    this.sp.hold(m.x, m.y - 0.1, m.z, 0.35 + 0.35 * k);
    this.sp.brush(HALO, TINT[t.kind], 1, 22 + 10 * k, 0, 0, 0, true);
    this.sp.hold(m.x, m.y + 0.35, m.z, 0.3 + 0.4 * k);
  }
  /** Луч гаснет при падении замка: место кристалла для искр. */
  snuff(i: number) {
    this.dark = Math.max(this.dark, i + 1);
    return this.ctx.entities.crystal(i);
  }
}
