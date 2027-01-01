// Кочующий замок: взлёт, полёт, защитное поле, лёд под замком и куда идут враги, когда стен больше нет. Всё состояние — State.roam.
import * as N from './numbers';
import { spread } from './paths';
import { origin } from './roads';
import { CASTLE, CRAG, STEP, type Cell, type Enemy, type EnemyKind, type Level, type Roam, type SimEvent, type State } from './schema';
import { isBoss } from './bosses';
import type { Battle } from './battle';

const HALF = CASTLE >> 1;
/** Ближе этого к краю карты замок не подлетает. */
const RIM = 4;
/** Раз во столько шагов растёт и тает лёд. */
const BEAT = 8;
export const freshRoam = (l: Level): Roam => ({
  since: null, x: l.castle.x + 0.5, z: l.castle.z + 0.5, lift: 0, to: null, shield: 0, maxShield: 0, wait: 0, ice: [], flown: 0, moves: 0, drowned: 0,
});
/** Своя копия карты для партии: клетка замка и двор под ним меняются, исходная карта остаётся какой была. */
export function ownLevel(l: Level, s: State): Level {
  const own: Level = { ...l, castle: { ...l.castle }, layers: { ...l.layers, moveCost: l.layers.moveCost.slice() } };
  origin.set(own, l);
  if (s.roam && s.roam.since !== null) leave(own, s.roam);
  return own;
}
/** Двор под улетевшим замком: по нему можно ходить. */
function leave(l: Level, r: Roam) {
  const { x, z } = l.castle,
    S = l.size;
  for (let b = z - HALF; b <= z + HALF; b++) for (let a = x - HALF; a <= x + HALF; a++) l.layers.moveCost[b * S + a] = 3;
  l.castle.x = Math.floor(r.x);
  l.castle.z = Math.floor(r.z);
}
/** Насколько войско перестроилось к волне n: 0 — прежнее, 1 — ближнего боя не осталось. */
export function learnt(s: State, l: Level, n: number) {
  if (!l.mission.roam) return 0;
  const from = N.ROAM.race || s.roam?.since;
  return from === null || from === undefined ? 0 : Math.min(1, Math.max(0, (n - from) / N.ROAM.learn));
}
/** Откуда враг достаёт летящий замок; 0 — никак. Летуны и осадные живут по своим правилам. */
const reachOf = (e: Enemy) => (e.spear ? N.SPEAR.r : isBoss(e.kind) ? N.ROAM.lord : 0);

export class Flight {
  /** Где замку есть место: вокруг утёсов и у края его нет. */
  private sky: { size: number; cost: Float32Array; open: Uint8Array; tower: Int32Array; dist: Float32Array; next: Int16Array; aim: Int16Array };
  private way = '';
  /** Клетка, в которой замок был, когда считали дороги и лучи. */
  private cell: number;
  private ice = new Map<number, Roam['ice'][number]>();
  constructor(
    private b: Battle,
    readonly r: Roam,
  ) {
    const { size: S, layers } = b.level,
      n = S * S;
    this.sky = { size: S, cost: new Float32Array(n).fill(1), open: new Uint8Array(n), tower: new Int32Array(n), dist: new Float32Array(n), next: new Int16Array(n), aim: new Int16Array(n) };
    for (let z = RIM; z < S - RIM; z++)
      for (let x = RIM; x < S - RIM; x++) {
        let ok = 1;
        for (let b = z - HALF; b <= z + HALF; b++) for (let a = x - HALF; a <= x + HALF; a++) if (layers.height[b * S + a] >= CRAG && Math.hypot(a - x, b - z) < 2.7) ok = 0;
        this.sky.open[z * S + x] = ok;
      }
    this.cell = this.at();
  }
  /** После загрузки: вернуть лёд на поле дорог. */
  thaw() {
    for (const q of this.r.ice) {
      this.ice.set(q.i, q);
      if (q.solid) this.floe(q);
    }
  }
  get up() {
    return this.r.since !== null;
  }
  /** Летит прямо сейчас: лучи слабее. */
  get moving() {
    return this.r.to !== null;
  }
  private at() {
    return Math.floor(this.r.z) * this.b.level.size + Math.floor(this.r.x);
  }
  /** Ближайшее к точке место, где замок помещается и куда может долететь. */
  berth(to: { x: number; z: number }) {
    const S = this.sky.size,
      x = Math.max(RIM + 0.5, Math.min(S - RIM - 0.5, to.x)),
      z = Math.max(RIM + 0.5, Math.min(S - RIM - 0.5, to.z));
    this.plot(this.at());
    if (isFinite(this.sky.dist[Math.floor(z) * S + Math.floor(x)])) return { x, z };
    let best = { x: this.r.x, z: this.r.z },
      low = Infinity;
    for (let i = 0; i < S * S; i++) {
      if (!isFinite(this.sky.dist[i])) continue;
      const a = (i % S) + 0.5,
        b = ((i / S) | 0) + 0.5,
        d = Math.hypot(a - x, b - z);
      if (d < low) {
        low = d;
        best = { x: a, z: b };
      }
    }
    return best;
  }
  /** Пути по небу к клетке; повторно не считаются. */
  private plot(goal: number) {
    if (this.way === `${goal}`) return;
    this.way = `${goal}`;
    spread(this.sky, [goal], 0, true);
  }
  rise(ev: SimEvent[]) {
    const { s, level } = this.b;
    this.r.since = s.wave;
    this.r.maxShield = this.r.shield = this.limit();
    leave(level, this.r);
    this.cell = this.at();
    ev.push({ e: 'rise' });
  }
  limit() {
    return N.ROAM.shield + N.ROAM.step * (this.b.s.source.level - 1);
  }
  /** Шаг полёта. true — замок в другой клетке: лучи и дороги надо искать заново. */
  step(ev: SimEvent[]): boolean {
    const { r, b } = this,
      { s } = b;
    if (!this.up) return false;
    if (r.lift < 1) r.lift = Math.min(1, r.lift + STEP / N.ROAM.rise);
    else if (r.to) this.sail(r.to, ev);
    this.mend();
    let moved = false;
    if (this.cell !== this.at()) {
      this.cell = this.at();
      b.level.castle.x = Math.floor(r.x);
      b.level.castle.z = Math.floor(r.z);
      moved = true;
    }
    if (s.tick % BEAT === 0 && this.freeze(ev) && !moved) this.chase();
    // молнии замка: кто стоит под ним и не достаёт, тому не уцелеть — волна не может длиться вечно
    if (s.tick % 15 === 0)
      for (const e of s.enemies) {
        if (e.hp <= 0 || e.layer !== 'ground' || typeof e.prey === 'number' || e.prey === 'castle' || e.prey === 'beam') continue;
        const c = b.field.cell(e.x, e.z);
        if (c >= 0 && b.field.next[c] < 0) b.hurt(e, N.ROAM.bite * STEP * 15, undefined, 'spark', ev);
      }
    return moved;
  }
  private sail(to: { x: number; z: number }, ev: SimEvent[]) {
    const { r, sky } = this,
      S = sky.size,
      goal = Math.floor(to.z) * S + Math.floor(to.x);
    this.plot(goal);
    const here = this.at(),
      aim = here === goal ? -1 : sky.aim[here],
      tx = aim < 0 || aim === goal ? to.x : (aim % S) + 0.5,
      tz = aim < 0 || aim === goal ? to.z : ((aim / S) | 0) + 0.5,
      dx = tx - r.x,
      dz = tz - r.z,
      d = Math.hypot(dx, dz),
      v = Math.min(d, N.ROAM.speed * STEP);
    if (d > 1e-6) {
      r.x += (dx / d) * v;
      r.z += (dz / d) * v;
      r.flown += v;
    }
    if (Math.hypot(to.x - r.x, to.z - r.z) < 1e-6) {
      r.x = to.x;
      r.z = to.z;
      r.to = null;
      ev.push({ e: 'arrive' });
    }
  }
  /** Поле чинится маной хранилища, когда по нему какое-то время не бьют. */
  private mend() {
    const { r } = this,
      { store } = this.b.s;
    r.maxShield = this.limit();
    if (r.wait > 0) r.wait = Math.max(0, r.wait - STEP);
    else if (r.shield < r.maxShield && store.mana > 0) {
      const add = Math.min(N.ROAM.mend * STEP, r.maxShield - r.shield, store.mana / N.ROAM.mana);
      r.shield += add;
      store.mana = Math.max(0, store.mana - add * N.ROAM.mana);
    }
  }
  /** Сколько урона прошло сквозь поле к стенам. */
  guard(amount: number, ev: SimEvent[]) {
    const { r } = this;
    if (!this.up) return amount;
    const took = Math.min(r.shield, amount);
    if (took > 0) {
      r.shield -= took;
      const broken = r.shield <= 1e-9;
      if (broken) r.shield = 0;
      r.wait = broken ? N.ROAM.down : Math.max(r.wait, N.ROAM.wait);
      ev.push({ e: 'guard', amount: took, broken });
    }
    return amount - took;
  }

  // ——— лёд
  private floe(q: Roam['ice'][number]) {
    const f = this.b.field;
    f.open[q.i] = q.solid ? 1 : 0;
    // на тающий лёд не зовём, но сойти с него дают
    f.cost[q.i] = q.melt ? 30 : 3.5;
  }
  /** Лёд растёт от замка к берегам, вдали от него тает. true — ходить теперь можно не там, где раньше. */
  private freeze(ev: SimEvent[]) {
    const { r, b, ice } = this,
      { size: S, layers } = b.level,
      dt = STEP * BEAT,
      away = (i: number) => Math.hypot((i % S) + 0.5 - r.x, ((i / S) | 0) + 0.5 - r.z);
    let changed = false;
    if (r.lift >= 1) {
      // прямо под замком вода замерзает сама, дальше лёд ползёт от готового
      const fresh: number[] = [];
      for (let z = Math.floor(r.z - N.ICE.r); z <= r.z + N.ICE.r; z++)
        for (let x = Math.floor(r.x - N.ICE.r); x <= r.x + N.ICE.r; x++) {
          const i = z * S + x;
          if (x < 0 || z < 0 || x >= S || z >= S || layers.ground[i] !== 2 || ice.has(i)) continue;
          const d = away(i);
          if (d > N.ICE.r) continue;
          if (d <= 1.6 || [1, -1, S, -S].some(k => (ice.get(i + k)?.t ?? 0) >= 0.5)) fresh.push(i);
        }
      for (const i of fresh) {
        const q = { i, t: 0, solid: false, melt: false };
        ice.set(i, q);
        r.ice.push(q);
      }
    }
    let gone = false;
    for (const q of r.ice) {
      const near = away(q.i) <= N.ICE.r + 0.5;
      if (q.melt === near) {
        q.melt = !near;
        if (q.solid) {
          changed = true;
          this.floe(q);
        }
      }
      q.t = near ? Math.min(1, q.t + N.ICE.grow * dt) : q.t - N.ICE.melt * dt;
      if (!q.solid && q.t >= 1) {
        q.solid = changed = true;
        this.floe(q);
      } else if (q.t <= 0) {
        gone = true;
        if (q.solid) {
          q.solid = false;
          changed = true;
          this.floe(q);
          this.sink(q.i, ev);
        }
      }
    }
    if (gone) {
      r.ice = r.ice.filter(q => q.t > 0);
      ice.clear();
      for (const q of r.ice) ice.set(q.i, q);
    }
    return changed;
  }
  /** Лёд провалился: все, кто стоял на этой клетке, тонут. */
  private sink(i: number, ev: SimEvent[]) {
    const { s, field } = this.b;
    for (const e of s.enemies) if (e.hp > 0 && e.layer === 'ground' && field.cell(e.x, e.z) === i) this.drown(e, ev);
  }
  private drown(e: Enemy, ev: SimEvent[]) {
    ev.push({ e: 'drown', enemy: e.id, x: e.x, z: e.z });
    this.r.drowned++;
    this.b.hurt(e, e.hp + e.ward + 1, undefined, 'ice', ev);
  }

  // ——— куда идут враги
  /** Дороги к месту под замком. Если туда не дойти — к ближайшей клетке, куда дойти можно.
   * Зависит только от клетки замка, льда и построек: иначе загруженная партия пошла бы не так, как живая. */
  chase() {
    const { b } = this,
      { field, level } = b,
      S = level.size,
      cx = level.castle.x + 0.5,
      cz = level.castle.z + 0.5;
    // суша, до которой добираются от входов: остров посреди озера не в счёт, пока к нему нет льда
    const seen = new Uint8Array(S * S),
      line = level.gates.map(g => g.cell.z * S + g.cell.x).filter(i => field.open[i]);
    for (const i of line) seen[i] = 1;
    for (let k = 0; k < line.length; k++) {
      const v = line[k],
        x = v % S;
      for (const d of [1, -1, S, -S]) {
        const u = v + d;
        if (u < 0 || u >= S * S || seen[u] || !field.open[u] || Math.abs((u % S) - x) > 1) continue;
        seen[u] = 1;
        line.push(u);
      }
    }
    const far = (i: number) => Math.hypot((i % S) + 0.5 - cx, ((i / S) | 0) + 0.5 - cz);
    let low = Infinity;
    for (const i of line) low = Math.min(low, far(i));
    const seeds: number[] = [],
      from: number[] = [];
    for (const i of line) {
      const d = far(i);
      if (d > Math.max(HALF + 0.5, low + 1)) continue;
      seeds.push(i);
      from.push(d * 0.4);
    }
    if (!seeds.length) for (const i of line.slice(0, 1)) (seeds.push(i), from.push(0));
    field.chase(seeds, from);
  }
  /** Решить, бьёт ли враг на земле летящий замок. Остановился в своём месте кольца — стоит, пока замок не ушёл из радиуса. */
  mark(e: Enemy) {
    const r = reachOf(e),
      d = Math.hypot(e.x - this.r.x, e.z - this.r.z);
    if (!r || d > r) {
      if (e.prey === 'castle') e.prey = null;
      return;
    }
    if (e.prey !== 'castle' && d <= r - 0.3 - N.own(e.id * 5) * N.SPEAR.stand) e.prey = 'castle';
  }
  /** Своё место под замком для тех, кто дошёл: не все в одну точку. */
  spot(e: Enemy) {
    return { x: this.r.x + (N.own(e.id) - 0.5) * (CASTLE - 1), z: this.r.z + (N.own(e.id * 3) - 0.5) * (CASTLE - 1) };
  }
}
/** Учится ли этот новобранец метать копьё: доля растёт с каждой волной. */
export const spears = (kind: EnemyKind, id: number, k: number) => kind === 'infantry' && k > 0 && N.own(id * 13) < k;
/** Куда выйти землекопу под летящим замком: он к замку не достаёт, поэтому всегда идёт к башне; башен нет — к замку. */
export const under = (b: Battle): Cell => ({ x: Math.floor(b.mid.x), z: Math.floor(b.mid.z) });
