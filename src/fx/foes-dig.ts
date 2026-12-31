// Землекоп под землёй: бугор, борозда за ним, место выхода. Рисуется по State, поэтому верно на паузе и сразу после загрузки.
// Выходящие в одно место рисуются одним местом выхода и одним бугром.
import type { Ctx } from '../core/types';
import { STEP, type Enemy, type SimEvent, type State } from '../sim/schema';
import { at, groundY } from '../core/layout';
import { clamp } from '../core/anim';
import { DUST, EMBER, STONE_DARK, type RGB } from './colors';
import { RING, type Decals } from './decals';
import type { Cover } from './foes-cover';
import { EXIT, FURROW, MOUND, PIT, SINK, VENT } from './spots-foes';
import { CRUMB, SMOKE as PUFF, SPARKLE, STONE, type Sprites } from './sprites';
import { PLATE } from './sprites-paths';
/** Секунд роет вверх на месте выхода: DIGGER.rise в правилах. */
const RISE_T = 3,
  /** Звеньев борозды и клеток между ними; секунд она держится, когда землекоп вышел. */
  LINKS = 7,
  GAP = 0.42,
  FADE = 2.5,
  TRACKS = 48,
  EXITS = 24,
  /** Старый Крот против землекопа: во сколько раз больше бугор и шире борозда. */
  MOLE = 2.15;
/** Земля по видам: трава, камень, вода, болото, брод. */
export const SOIL: readonly RGB[] = [
  [0.15, 0.088, 0.052],
  [0.15, 0.14, 0.155],
  [0.12, 0.22, 0.28],
  [0.12, 0.1, 0.05],
  [0.14, 0.15, 0.13],
];
const WARN: RGB = [1.55, 0.6, 0.13],
  /** От бугра за преградой остаётся контур, поэтому ярче. */
  BEHIND: RGB = [0.62, 0.32, 0.12],
  BLAST: RGB = [0.95, 0.36, 0.09];
interface Track {
  id: number;
  x: Float32Array;
  z: Float32Array;
  a: Float32Array;
  /** Последнее звено и сколько их всего. */
  head: number;
  n: number;
  /** Секунд до исчезновения; у идущего FADE. */
  left: number;
  live: boolean;
  shown: boolean;
  /** Во сколько раз шире обычной. */
  wide: number;
}
interface Exit {
  key: number;
  x: number;
  z: number;
  n: number;
  /** Ближайший: сколько клеток идти; меньшее время до выхода, 9 — никто ещё не дошёл. */
  far: number;
  rise: number;
  /** Показан знаком поверх преграды и ещё не роет вверх. */
  sign: boolean;
}
interface Hump {
  x: number;
  y: number;
  z: number;
  k: number;
  big: number;
}
type Ev<K extends SimEvent['e']> = Extract<SimEvent, { e: K }>;
export class Digs {
  private tracks: Track[] = Array.from({ length: TRACKS }, () => ({ id: -1, x: new Float32Array(LINKS), z: new Float32Array(LINKS), a: new Float32Array(LINKS), head: 0, n: 0, left: 0, live: false, shown: true, wide: 1 }));
  private exits: Exit[] = Array.from({ length: EXITS }, () => ({ key: -1, x: 0, z: 0, n: 0, far: 0, rise: 9, sign: false }));
  private humps: Hump[] = Array.from({ length: TRACKS + EXITS }, () => ({ x: 0, y: 0, z: 0, k: 0, big: 0 }));
  private e = 0;
  private h = 0;
  /** Частиц на этот кадр. */
  private left = 0;
  constructor(
    private ctx: Ctx,
    private sp: Sprites,
    private spots: Decals,
    private cover: Cover,
    private rnd: () => number,
    private rich: number,
  ) {}
  /** Первый кадр после загрузки: землекопы копают уже давно. */
  private old = true;
  reset() {
    this.old = true;
    for (const t of this.tracks) t.id = -1;
  }
  private soil(x: number, z: number) {
    const { level } = this.ctx.sim;
    return SOIL[at(level, level.layers.ground, x, z)] ?? SOIL[0];
  }
  /** Высота со сглаженной ступенью: бугор въезжает на холм, а не прыгает. */
  private ramp(x: number, z: number) {
    const { level } = this.ctx.sim,
      r = 0.34;
    return (groundY(level, x, z) * 2 + groundY(level, x + r, z) + groundY(level, x - r, z) + groundY(level, x, z + r) + groundY(level, x, z - r)) / 6;
  }
  private track(e: Enemy, x: number, z: number) {
    let t: Track | null = null,
      spare: Track | null = null;
    for (const q of this.tracks) {
      if (q.id === e.id) t = q;
      else if (q.id < 0) spare ??= q;
    }
    if (!t) {
      if (!spare) return;
      t = spare;
      t.id = e.id;
      t.n = t.head = 0;
      t.wide = e.kind === 'mole' ? MOLE : 1;
      // пришёл из сохранения: борозда сразу лежит позади; нырнул сейчас — ещё не накопал
      for (let i = this.old ? LINKS - 1 : 0; i >= 0; i--) this.link(t, x - Math.sin(e.dir) * GAP * t.wide * i, z - Math.cos(e.dir) * GAP * t.wide * i, e.dir);
    }
    t.live = t.shown = true;
    t.left = FADE;
    const dx = x - t.x[t.head],
      dz = z - t.z[t.head];
    if (dx * dx + dz * dz > (GAP * t.wide) ** 2) this.link(t, x, z, Math.atan2(dx, dz));
  }
  private link(t: Track, x: number, z: number, a: number) {
    t.head = (t.head + 1) % LINKS;
    t.x[t.head] = x;
    t.z[t.head] = z;
    t.a[t.head] = a;
    t.n = Math.min(LINKS, t.n + 1);
  }
  private exit(e: Enemy, x: number, z: number, rise: number) {
    const g = e.goal!,
      key = g.z * 1000 + g.x;
    let q: Exit | null = null;
    for (let i = 0; i < this.e && !q; i++) if (this.exits[i].key === key) q = this.exits[i];
    if (!q) {
      if (this.e >= EXITS) return;
      q = this.exits[this.e++];
      q.key = key;
      q.x = g.x + 0.5;
      q.z = g.z + 0.5;
      q.n = 0;
      q.far = 99;
      q.rise = 9;
      q.sign = false;
    }
    q.n++;
    q.far = Math.min(q.far, Math.hypot(q.x - x, q.z - z));
    if (rise > 0) q.rise = Math.min(q.rise, rise);
  }
  /** Идёт вплотную за другим: два бугра рядом — каша, поэтому растёт первый. */
  private joins(x: number, z: number) {
    for (let i = 0; i < this.h; i++) {
      const q = this.humps[i];
      if ((q.x - x) ** 2 + (q.z - z) ** 2 > 0.45) continue;
      if (q.big < 1.4) q.big = Math.min(1.4, q.big + 0.07);
      return true;
    }
    return false;
  }
  /** Уже у места, где роют вверх: там один общий бугор. */
  private arrived(x: number, z: number) {
    for (let i = 0; i < this.e; i++) {
      const q = this.exits[i];
      if (q.rise < 9 && (q.x - x) ** 2 + (q.z - z) ** 2 < 0.8) return true;
    }
    return false;
  }
  /** Борозду сливающегося рисует тот, за кем он идёт. */
  private drop(id: number) {
    for (const t of this.tracks) if (t.id === id) t.shown = false;
  }
  private hump(x: number, z: number, k: number, big: number) {
    if (this.h >= this.humps.length) return;
    // дальние первыми: ближний бугор ложится поверх
    let i = this.h++;
    const last = this.humps[i];
    for (; i > 0 && this.humps[i - 1].x + this.humps[i - 1].z > x + z; i--) this.humps[i] = this.humps[i - 1];
    this.humps[i] = last;
    last.x = x;
    last.y = this.ramp(x, z);
    last.z = z;
    last.k = k;
    last.big = big;
  }
  update(game: number, s: State) {
    const { spots, sp, rnd, ctx } = this,
      { stage } = ctx,
      { level } = ctx.sim;
    this.e = this.h = 0;
    this.left = ctx.quality.level === 2 ? 110 : 60;
    for (const t of this.tracks) t.live = false;
    let under = 0;
    for (const e of s.enemies) if (e.layer === 'under' && e.hp > 0) under++;
    // Крот первым: соседние землекопы сливаются с его бугром, а не он с их
    for (let pass = 0; pass < 2; pass++) for (const e of s.enemies) {
      if (e.layer !== 'under' || e.hp <= 0 || (e.kind === 'mole') !== (pass === 0)) continue;
      const mole = pass === 0,
        f = ctx.entities.enemy(e.id),
        x = f ? f.x : e.x,
        z = f ? f.z : e.z,
        rise = e.rise > 0 ? Math.max(0.001, e.rise - ctx.alpha * STEP) : 0;
      this.track(e, x, z);
      if (e.goal) this.exit(e, x, z, rise);
      if (rise > 0 || !stage.sees(x, z, 1)) continue;
      if (!mole && this.joins(x, z)) {
        this.drop(e.id);
        continue;
      }
      this.hump(x, z, mole ? 0.12 : 0, mole ? MOLE : 1);
      if (mole && rnd() < game * 26 * this.rich) {
        const y = groundY(level, x, z),
          a = rnd() * 6.283;
        sp.floor = y;
        sp.brush(rnd() < 0.4 ? STONE : CRUMB, this.soil(x, z), 0.65, rnd() < 0.4 ? 8 : 4, 3, 10, 0, false, false);
        sp.put(x + Math.sin(a) * 0.6, y + 0.35, z + Math.cos(a) * 0.6, Math.sin(a) * 1.4, 2 + rnd() * 1.6, Math.cos(a) * 1.4);
        sp.brush(PUFF, DUST, 0.8, 8, 16, -0.4, 2);
        sp.put(x - Math.sin(e.dir) * 0.7, y + 0.1, z - Math.cos(e.dir) * 0.7, Math.sin(a), 0.4, Math.cos(a));
      }
      // комья летят из-под бугра; толпа не сорит больше дюжины
      if (rnd() < game * 9 * this.rich * Math.min(1, 12 / under)) {
        const y = groundY(level, x, z);
        sp.floor = y;
        sp.brush(CRUMB, this.soil(x, z), 0.5, 3, 2, 9);
        sp.put(x, y + 0.3, z, (rnd() - 0.5) * 1.6, 1.4 + rnd(), (rnd() - 0.5) * 1.6);
      }
    }
    this.old = false;
    // места выхода
    for (let i = 0; i < this.e; i++) {
      const q = this.exits[i];
      if (!stage.sees(q.x, q.z, 1.5)) continue;
      const y = groundY(level, q.x, q.z),
        k = q.rise < 9 ? clamp(1 - q.rise / RISE_T, 0.02, 1) : 0,
        r = 0.58 + 0.06 * clamp(1 - q.far / 9, 0, 1) + 0.26 * k + 0.035 * Math.min(6, q.n - 1),
        hid = this.cover.hides(q.x, y + 0.1, q.z);
      // закрытый знак меньше клетки, и спящие соседи делят один: ряд меток вдоль стены не сливается в пояс
      q.sign = hid && !k;
      let same = false;
      for (let j = 0; j < i && q.sign && !same; j++) same = this.exits[j].sign && Math.hypot(this.exits[j].x - q.x, this.exits[j].z - q.z) < 2.3;
      if (same) q.sign = false;
      else spots.hold(EXIT, q.x, y, q.z, hid ? 0.36 + 0.08 * k : r, k, WARN, (q.key * 0.618) % 1, hid);
      if (!k) continue;
      this.hump(q.x, q.z, k, 1.1 + 0.35 * k + 0.05 * Math.min(6, q.n - 1));
      if (rnd() < game * (5 + 16 * k) * this.rich) {
        sp.floor = y;
        sp.brush(CRUMB, this.soil(q.x, q.z), 0.6, 3, 2, 9);
        sp.put(q.x, y + 0.3, q.z, (rnd() - 0.5) * 2.4, 1.6 + rnd() * (1 + 2 * k), (rnd() - 0.5) * 2.4);
      }
    }
    // борозды: свежая у бугра, к хвосту осыпается
    for (const t of this.tracks) {
      if (t.id < 0) continue;
      if (!t.live && (t.left -= game) <= 0) {
        t.id = -1;
        continue;
      }
      if (!t.shown || !stage.sees(t.x[t.head], t.z[t.head], 3)) continue;
      const w = t.live ? 1 : t.left / FADE;
      for (let i = t.n - 1; i >= 0; i--) {
        const j = (t.head - i + LINKS) % LINKS,
          x = t.x[j],
          z = t.z[j];
        spots.hold(FURROW, x, groundY(level, x, z), z, 0.36 * t.wide, (1 - (i / LINKS) * 0.85) * w, this.soil(x, z), t.a[j]);
      }
    }
    for (let i = 0; i < this.h; i++) {
      const q = this.humps[i];
      if (q.big < MOLE && !q.k && this.arrived(q.x, q.z)) continue;
      const hid = this.cover.hides(q.x, q.y + 0.35, q.z),
        w = Math.round(13 * q.big) * 2;
      spots.hold(MOUND, q.x, q.y, q.z, w, Math.round(13 * q.big + 3 * q.k), hid ? BEHIND : this.soil(q.x, q.z), q.k, hid);
      if (q.k > 0.12 || (q.k && q.big < MOLE)) spots.hold(VENT, q.x, q.y + 0.1, q.z, w + 6, 16 + 26 * q.k, WARN, q.k, hid);
    }
  }
  private burst(n: number, x: number, y: number, z: number, v: number, up: number, spread: number, delay = 0) {
    const { rnd, sp } = this;
    n = Math.min(this.left, Math.ceil(n * this.rich));
    this.left -= n;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283,
        q = v * (0.35 + 0.65 * rnd()),
        s = Math.sin(a),
        c = Math.cos(a);
      sp.put(x + s * spread, y, z + c * spread, s * q, up * (0.45 + 0.75 * rnd()), c * q, delay, 0, 0.7 + rnd() * 0.5);
    }
  }
  /** Вышел: земля фонтаном, яма, кольцо. */
  surface(e: Ev<'surface'>) {
    const { ctx, sp } = this;
    if (!ctx.stage.sees(e.x, e.z, 1.5)) return;
    const y = groundY(ctx.sim.level, e.x, e.z),
      soil = this.soil(e.x, e.z);
    sp.floor = y;
    let mole = false;
    for (const q of ctx.sim.state.enemies) if (q.id === e.enemy) mole = q.kind === 'mole';
    if (mole) this.heave(e.x, y, e.z, soil);
    // двенадцатый за кадр уже не сорит: первые показали всё
    if (this.left > 0) {
      sp.brush(CRUMB, soil, 0.95, 4, 3, 10);
      this.burst(16, e.x, y + 0.15, e.z, 2.2, e.forced ? 6 : 4.8, 0.25);
      sp.brush(CRUMB, STONE_DARK, 0.8, 3, 2, 10);
      this.burst(8, e.x, y + 0.15, e.z, 3, 3.4, 0.2);
      sp.brush(SPARKLE, EMBER, 0.55, 3, 1, 5, 1);
      this.burst(7, e.x, y + 0.2, e.z, 1.8, 3.6, 0.15);
      sp.brush(PUFF, DUST, 0.9, 9, 17, -0.5, 2.4);
      this.burst(7, e.x, y + 0.1, e.z, 1.9, 0.9, 0.3);
      this.spots.put(RING, e.x, y, e.z, 0.8, 1.6, BLAST, 0.4);
      ctx.marks.add('crack', e.x, e.z, 0.8, 0.45);
      ctx.stage.shake(0.12);
    }
    this.spots.put(PIT, e.x, y, e.z, 0.4, mole ? 1.5 : 0.72, soil, 5);
  }
  /** Крот вылезает: плиты дёрна встают дыбом, пыль кольцом. */
  private heave(x: number, y: number, z: number, soil: RGB) {
    const { sp, rnd } = this;
    for (let i = Math.ceil(22 * this.rich); i > 0; i--) {
      const a = i * 2.4,
        v = 1.2 + rnd() * 1.6;
      sp.brush(i % 3 ? STONE : PLATE, i % 2 ? soil : STONE_DARK, 1, i % 3 ? 9 : 15, 8, 11, 0, false, i % 3 > 0);
      sp.put(x + Math.sin(a) * 0.6, y + 0.1, z + Math.cos(a) * 0.6, Math.sin(a) * v, 3 + rnd() * 3, Math.cos(a) * v);
    }
    sp.brush(PUFF, DUST, 1.2, 13, 24, -0.5, 2);
    for (let i = Math.ceil(14 * this.rich); i > 0; i--) {
      const a = (i / 14) * 6.283;
      sp.put(x + Math.sin(a) * 0.7, y + 0.15, z + Math.cos(a) * 0.7, Math.sin(a) * 3, 0.5, Math.cos(a) * 3);
    }
    this.spots.put(RING, x, y, z, 0.9, 2.6, BLAST, 0.5);
    this.ctx.stage.shake(0.35);
  }
  /** Ушёл вниз: земля проваливается воронкой. */
  burrow(e: Ev<'burrow'>) {
    const { ctx, sp } = this;
    if (!ctx.stage.sees(e.x, e.z, 1.5)) return;
    const y = groundY(ctx.sim.level, e.x, e.z),
      soil = this.soil(e.x, e.z);
    this.spots.put(SINK, e.x, y, e.z, 0.95, 0.6, soil, 1.3);
    sp.floor = y;
    sp.brush(CRUMB, soil, 0.6, 3, 2, 9);
    this.burst(10, e.x, y + 0.3, e.z, 1.6, 2.6, 0.2);
    sp.brush(PUFF, DUST, 0.7, 7, 13, -0.3, 2.5);
    this.burst(5, e.x, y + 0.1, e.z, 1.4, 0.4, 0.4);
  }
}
