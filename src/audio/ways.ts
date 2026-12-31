// Пути башен и сочетания стихий: какой записью бьёт башня, хор Лучей, короткие подписи сочетаний, старшее «улучшено».
import type { SimEvent, Path, State } from '../sim/schema';
import type { Bank } from './bank';
import { Loop, type Engine } from './engine';
import type { RecordName } from './records';
import type { Voice } from './sky';
const span = (a: number, b: number) => a + Math.random() * (b - a);
/** Луч: накал поднимает голос на квинту (доли октавы) и усиливает его. У Иглы накал вдвое выше — и подъём вдвое больше. */
export const HEAT = { up: 7 / 12, low: 0.55, grow: 0.75, needle: 14 / 12 } as const;
/** Подпись сочетания: каждая не чаще, с. Под ней идёт сам выстрел, поэтому бой ей не уступает. */
const SIGN = { gap: 0.5, gain: 1.15, first: 1.7 } as const;
/** Запись выстрела: у башни с путём своя. */
export const shotName = (kind: string, path: Path | null | undefined) => (path ? `${kind}_${path}` : kind) as RecordName;
/** Веер — ля и фа по сторонам от ре обычного Луча: трезвучие вместо одной ноты. Ведёт себя как одна петля. */
export class Fan {
  readonly all: Loop[];
  constructor(e: Engine, bank: Bank, bus: 'mob' | 'solo' = 'mob') {
    this.all = [0, 1].map(() => new Loop(e, bank, 'ray', bus));
  }
  get on() {
    return this.all.some(l => l.on);
  }
  set(level: number, pan: number, tau: number, rate = 1) {
    this.all[0].set(level * 0.8, pan - 0.3, tau, rate * 0.7492);
    this.all[1].set(level * 0.55, pan + 0.3, tau, rate * 1.1892);
  }
}
/** Один голос на все Лучи каждого пути: сила — сколько их жжёт и как близко, высота — средний накал. */
export class Rays {
  readonly plain: Loop;
  readonly fan: Fan;
  readonly needle: Loop;
  private n = [0, 0, 0];
  private hot = [0, 0, 0];
  private pan = [0, 0, 0];
  constructor(
    e: Engine,
    bank: Bank,
    private v: Pick<Voice, 'atTower'>,
  ) {
    this.plain = new Loop(e, bank, 'ray', 'mob');
    this.fan = new Fan(e, bank);
    this.needle = new Loop(e, bank, 'ray', 'mob');
  }
  update(s: State, run: boolean) {
    const { n, hot, pan } = this;
    n.fill(0);
    hot.fill(0);
    pan.fill(0);
    if (run)
      for (const t of s.towers) {
        if (t.kind !== 'ray' || t.target === null || t.hungry) continue;
        const at = this.v.atTower(t.id),
          i = t.path === 'a' ? 1 : t.path === 'b' ? 2 : 0;
        n[i] += at.gain;
        hot[i] += t.heat * at.gain;
        pan[i] += at.pan * at.gain;
      }
    // разные пути вместе ненамного громче одного
    const k = 1 / Math.sqrt(Math.max(1, +(n[0] > 0) + +(n[1] > 0) + +(n[2] > 0)));
    this.sing(this.plain, 0, k, HEAT.up);
    this.sing(this.fan, 1, k, HEAT.up);
    this.sing(this.needle, 2, k * 0.85, HEAT.needle);
  }
  private sing(l: Loop | Fan, i: number, k: number, up: number) {
    const n = this.n[i],
      hot = this.hot[i] / n;
    if (n) l.set(k * (1 - Math.exp(-1.3 * n)) * (HEAT.low + HEAT.grow * hot), (this.pan[i] / n) * 0.8, 0.12, 2 ** (up * hot));
    else l.set(0, 0, 0.09);
  }
}
/** true — событие озвучено здесь целиком. */
export function hearWay(e: SimEvent, v: Voice): boolean {
  if (e.e === 'combo') {
    v.play(`combo_${e.kind}`, 'mob', e.first ? SIGN.first : SIGN.gain, span(0.95, 1.06), v.at(e.at.x, e.at.z, 0.5), SIGN.gap);
    return true;
  }
  if (e.e !== 'upgraded' || !e.path) return false;
  v.deed('upgraded_way', 1, v.atTower(e.tower), 0.08, 0.72);
  return true;
}
