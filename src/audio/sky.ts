// «Небо и глубина»: Вихрь, Глубина и ровный голос Луча, летуны, землекопы, осадные, пожиратели, шаманы, заклинания.
import type { Ctx, SimEvent } from '../core/types';
import type { SpellKind, State } from '../sim/schema';
import type { Bank } from './bank';
import { CENTER, Loop, clamp, type Bus, type Engine, type Place } from './engine';
import type { RecordName } from './records';
const span = (a: number, b: number) => a + Math.random() * (b - a);
/** Предупреждения: слышны всегда, но дюжина разом — не дюжина звуков. gap — не чаще, с; duck — насколько уступает бой. */
export const WARN = {
  rise: { gap: 0.7, duck: 0.45 },
  surface: { gap: 0.45, duck: 0.4 },
  boulder: { gap: 0.4, duck: 0.5 },
} as const;
type Warn = keyof typeof WARN;
const WARNS = Object.keys(WARN) as Warn[];
/** Заклинание: на сколько секунд и насколько глубоко уступает всё остальное. */
const CASTS: Record<SpellKind, [name: RecordName, sec: number, deep: number]> = {
  meteor: ['cast_meteor', 0.9, 0.6],
  quake: ['cast_quake', 1, 0.45],
  dome: ['cast_dome', 0.5, 0.6],
  tide: ['cast_tide', 1, 0.5],
};
/** Луч: накал поднимает голос на квинту (доли октавы) и усиливает его. */
export const HEAT = { up: 7 / 12, low: 0.55, grow: 0.75 } as const;
export interface Voice {
  at(x: number, z: number, up?: number, floor?: number): Place;
  atTower(id: number, floor?: number): Place;
  /** brief — столько секунд звук идёт в полную силу, дальше гаснет. */
  play(n: RecordName, bus: Bus, gain?: number, rate?: number, at?: Place, gap?: number, brief?: number): boolean;
  /** Сейчас прозвучало то, чему уступают и заклинания. */
  urgent(): void;
  /** Дело игрока: в волне короче и тише. */
  deed(n: RecordName, rate: number, at: Place, gap?: number, soft?: number): void;
}
/** Последнее, что нужно сказать: место ближайшего к замку из всей пачки. */
interface Note {
  x: number;
  z: number;
  d: number;
  k: number;
  tries: number;
}
export class Sky {
  private ray: Loop;
  private dig: Loop;
  private wings: Loop;
  private digK = 0;
  private digPan = 0;
  private wingK = 0;
  private wingPan = 0;
  /** Землекопы, о которых уже предупредили. */
  private rising = new Set<number>();
  /** Осадные, чей снаряд в воздухе: к удару бросавший мог погибнуть. */
  private throwers = new Set<number>();
  private notes: Record<Warn, Note> = { rise: note(), surface: note(), boulder: note() };
  /** Сколько предупреждений прозвучало только что: каждое следующее тише. */
  private fuss: Record<Warn, number> = { rise: 0, surface: 0, boulder: 0 };
  /** То же для ударов в купол. */
  private knocks = 0;
  constructor(
    private e: Engine,
    bank: Bank,
    private ctx: Ctx,
    private v: Voice,
  ) {
    this.ray = new Loop(e, bank, 'ray', 'mob');
    this.dig = new Loop(e, bank, 'dig', 'mob');
    this.wings = new Loop(e, bank, 'wings', 'mob');
  }
  level(s: State) {
    // роющих вверх не запоминаем: в продолженной партии о них стоит предупредить снова
    this.rising.clear();
    this.throwers.clear();
    for (const l of s.lobs) this.throwers.add(l.enemy);
    this.digK = this.wingK = this.knocks = 0;
    for (const n of WARNS) {
      this.notes[n].k = this.notes[n].tries = 0;
      this.fuss[n] = 0;
    }
  }
  /** true — событие озвучено здесь целиком. */
  hear(e: SimEvent, s: State): boolean {
    const { v } = this;
    switch (e.e) {
      case 'shot': {
        // голос Луча ведёт update
        if (e.kind === 'ray') return true;
        if (e.kind !== 'gale' && e.kind !== 'depth') return false;
        const grow = Math.min(4, e.level - 1);
        v.play(e.kind, 'mob', 0.9 + 0.06 * grow + 0.15 * e.boost, span(0.94, 1.06) * (1 - 0.03 * grow) * (1 + 0.1 * e.boost), v.atTower(e.tower), 0.06);
        return true;
      }
      case 'built': {
        const crest = e.kind === 'relay' && s.relays.some(r => r.id === e.tower && r.crest);
        if (!crest && e.kind !== 'gale' && e.kind !== 'ray' && e.kind !== 'depth') return false;
        v.deed(crest ? 'crest' : `built_${e.kind as 'gale' | 'ray' | 'depth'}`, span(0.98, 1.02), v.atTower(e.tower), 0, 0.75);
        return true;
      }
      case 'cast': {
        const [n, sec, deep] = CASTS[e.spell];
        this.e.yield(sec, deep);
        v.play(n, 'main', 1, 1, e.spell === 'tide' ? CENTER : clear(v.at(e.at.x, e.at.z, 1, 0.8)));
        return true;
      }
      case 'impact':
        this.e.duck(0.7, 0.4);
        v.play('impact', 'main', 1.3, span(0.96, 1.04), clear(v.at(e.at.x, e.at.z, 0, 0.85)), 0, 0.4);
        return true;
      case 'blocked':
        // первый удар ясный, бой ему чуть уступает; под градом — всё тише и без уступки
        if (v.play('dome_hit', 'hurt', this.knocks < 0.5 ? 1.45 : 1 / (1 + 0.25 * this.knocks), span(0.97, 1.03), v.at(e.x, e.z, 1, 0.7), 0.2)) {
          if (this.knocks < 0.5) this.e.yield(0.2, 0.6);
          this.knocks = Math.min(4, this.knocks + 1);
        }
        return true;
      case 'surface':
        this.rising.delete(e.enemy);
        // выброшенный дрожью — заслуга игрока, а не беда
        this.warn('surface', e.x, e.z, e.forced ? 0.6 : 1);
        return true;
      case 'burrow':
        v.play('burrow', 'mob', 1, span(0.95, 1.05), v.at(e.x, e.z, 0), 0.2);
        return true;
      case 'lob': {
        this.throwers.add(e.enemy);
        const l = s.lobs.find(q => q.id === e.lob);
        v.play('lob', 'mob', 1, span(0.95, 1.05), l ? v.at(l.x0, l.z0, 1) : CENTER, 0.1);
        return true;
      }
      case 'strike': {
        // снаряд осадного; удар по замку при этом звучит как обычно
        if (!this.throwers.has(e.enemy)) return false;
        const c = this.ctx.sim.level.castle,
          p = e.prey === 'castle' ? { cell: c } : (s.towers.find(t => t.id === e.prey) ?? s.relays.find(t => t.id === e.prey));
        if (p) this.warn('boulder', p.cell.x + 0.5, p.cell.z + 0.5, e.prey === 'castle' ? 0.7 : 1);
        return e.prey !== 'castle';
      }
      case 'drink':
        this.near(e.enemy, 'drink', 'main', 0.4, 0.5);
        return true;
      case 'sated':
        this.near(e.enemy, 'sated', 'mob', 0, 0.3);
        return true;
      case 'shield':
        this.near(e.enemy, 'shield', 'mob', 0, 0.3);
        return true;
      case 'ward':
        if (e.broken) this.near(e.enemy, 'ward', 'mob', 0, 0.07);
        return true;
      case 'down':
        this.near(e.enemy, 'down', 'mob', 0, 0.1);
        return true;
      case 'takeoff':
        this.near(e.enemy, 'takeoff', 'mob', 0, 0.15);
        return true;
    }
    return false;
  }
  /** Звук у врага; погибшего в той же пачке озвучит его гибель. */
  private near(id: number, n: RecordName, bus: Bus, floor: number, gap: number) {
    const q = this.ctx.sim.state.enemies.find(x => x.id === id);
    if (q) this.v.play(n, bus, 1, span(0.95, 1.05), this.v.at(q.x, q.z, q.layer === 'air' ? 2 : 0.5, floor), gap);
  }
  private warn(n: Warn, x: number, z: number, k = 1) {
    const c = this.ctx.sim.level.castle,
      o = this.notes[n],
      d = Math.hypot(x - c.x - 0.5, z - c.z - 0.5);
    if (o.k && (o.k > k || (o.k === k && o.d <= d))) return;
    o.x = x;
    o.z = z;
    o.d = d;
    o.k = k;
  }
  /** Конец пачки событий или кадра: по одному звуку на вид, с места, которое ближе к замку. */
  flush() {
    for (const n of WARNS) {
      const o = this.notes[n];
      if (!o.k) continue;
      const at = this.v.at(o.x, o.z, 0.5, 0.8),
        { gap, duck } = WARN[n];
      // глуше за краем, но не до неузнаваемости; туман предупреждение не прячет
      at.lp = Math.max(at.lp, 4000);
      const said = this.v.play(n, 'main', (1.12 * o.k) / (1 + 0.35 * this.fuss[n]), span(0.96, 1.04), at, gap);
      // первое предупреждение не теряется: не нашлось места — ещё раз в следующем кадре, до полусекунды
      if (!said && this.fuss[n] < 0.5 && o.tries++ < 15) continue;
      if (said) {
        // уступает бой только первому: дюжина подряд не должна его качать
        if (this.fuss[n] < 0.5) {
          this.e.yield(0.4, duck);
          if (n !== 'boulder') this.v.urgent();
        }
        this.fuss[n] = Math.min(3, this.fuss[n] + 1);
      }
      o.k = o.tries = 0;
    }
  }
  /** Раз в четверть секунды: крылья в кадре, ход под землёй в кадре или у замка. */
  survey(s: State) {
    const { stage, sim } = this.ctx,
      c = sim.level.castle;
    let d = 0,
      dp = 0,
      w = 0,
      wp = 0;
    for (const q of s.enemies) {
      if (q.layer !== 'air' && q.layer !== 'under') continue;
      const seen = stage.sees(q.x, q.z, 1);
      if (q.layer === 'air') {
        if (!seen) continue;
        w++;
        wp += this.v.at(q.x, q.z, 2).pan;
      } else {
        const close = clamp(1 - (Math.hypot(q.x - c.x, q.z - c.z) - 5) / 6, 0, 1),
          k = Math.max(seen ? 0.6 : 0, close) * (q.rise > 0 ? 1.6 : 1);
        d += k;
        dp += this.v.at(q.x, q.z, 0).pan * k;
      }
    }
    this.digK = 1 - Math.exp(-d / 2);
    if (d) this.digPan = dp / d;
    this.wingK = 1 - Math.exp(-w / 5);
    if (w) this.wingPan = wp / w;
  }
  update(dt: number, s: State, run: boolean) {
    const cool = Math.exp(-dt / 2.5);
    for (const n of WARNS) this.fuss[n] *= cool;
    this.knocks *= cool;
    if (run)
      for (const q of s.enemies)
        if (q.rise > 0 && !this.rising.has(q.id)) {
          this.rising.add(q.id);
          this.warn('rise', q.x, q.z);
        }
    this.flush();
    this.dig.set(run ? this.digK : 0, this.digPan, 0.4);
    this.wings.set(run ? this.wingK : 0, this.wingPan, 0.3);
    // один голос на все Лучи: сила — сколько их жжёт и как близко, высота — средний накал
    let n = 0,
      hot = 0,
      pan = 0;
    if (run)
      for (const t of s.towers) {
        if (t.kind !== 'ray' || t.target === null || t.hungry) continue;
        const at = this.v.atTower(t.id);
        n += at.gain;
        hot += t.heat * at.gain;
        pan += at.pan * at.gain;
      }
    if (n) {
      hot /= n;
      this.ray.set((1 - Math.exp(-1.3 * n)) * (HEAT.low + HEAT.grow * hot), (pan / n) * 0.8, 0.12, 2 ** (HEAT.up * hot));
    } else this.ray.set(0, 0, 0.09);
  }
}
const note = (): Note => ({ x: 0, z: 0, d: 0, k: 0, tries: 0 }),
  /** Крупное и важное за краем кадра не глохнет. */
  clear = (at: Place) => {
    if (at !== CENTER) at.lp = 20000;
    return at;
  };
