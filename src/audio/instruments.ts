// Инструменты музыки: по нескольку нот, остальные — скоростью воспроизведения.
import { hiss, modes, tone, type Recipe, type Take } from './dsp';
const SR = 22050;
export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** Щипок: струна Карплуса — Стронга. */
function pluck(s: Take, f: number, g: number, soft: number, ring: number) {
  const { d, r, sr } = s,
    period = sr / f - 0.5,
    L = Math.floor(period),
    fr = period - L,
    buf = new Float32Array(L + 1);
  let lp = 0,
    mean = 0;
  for (let q = 0; q < 2; q++)
    for (let i = 0; i <= L; i++) {
      lp += (r() * 2 - 1 - lp) * (1 - soft);
      if (q) mean += (buf[i] = lp) / (L + 1);
    }
  for (let i = 0; i <= L; i++) buf[i] -= mean;
  let p = 0,
    prev = 0;
  for (let i = 0; i < d.length; i++) {
    const q = p + 1 > L ? 0 : p + 1,
      x = buf[p] * fr + buf[q] * (1 - fr);
    buf[p] = 0.5 * (x + prev) * ring;
    prev = x;
    d[i] += x * g * Math.min(1, i / 20);
    p = q;
  }
}
interface Inst {
  sec: number;
  notes: number[];
  make(s: Take, f: number): void | Generator<void>;
}
export const INST = {
  harp: {
    sec: 2.8,
    notes: [50, 57, 62, 69, 74, 81],
    make(s, f) {
      pluck(s, f, 0.5, 0.72, 0.997);
      modes(s, [[f, 1.4, 1]], 0.05, 0, 0.3);
    },
  },
  /** Мягкие голоса: аккорд дышит. */
  pad: {
    sec: 6,
    notes: [50, 57, 64, 71],
    *make(s, f) {
      for (const k of [0.9972, 1, 1.0031]) {
        tone(s, { dur: 6, a: 1.6, rel: 2.2, g: 0.15, f: f * k, h: [1, 0.42, 0.2, 0.08, 0.04] });
        yield;
      }
    },
  },
  /** Низкие смычки: темнота. Гармоники выше основного тона — чтобы слышал и телефон. */
  low: {
    sec: 5.5,
    notes: [38, 43, 48],
    *make(s, f) {
      for (const k of [0.9965, 1.0035]) {
        tone(s, {
          dur: 5.5,
          a: 0.7,
          rel: 1.8,
          g: 0.14,
          f: t => f * k * (1 + 0.003 * Math.sin(t * 29)),
          h: [0.8, 0.9, 0.7, 0.5, 0.4, 0.25, 0.15, 0.1],
        });
        yield;
      }
    },
  },
  bell: {
    sec: 3,
    notes: [74, 81],
    make(s, f) {
      modes(
        s,
        [
          [f, 2.6, 1],
          [f * 1.002, 2.3, 0.5],
          [f * 2.76, 0.8, 0.12],
          [f / 2, 1.8, 0.2],
        ],
        0.3,
        0,
        0.3,
      );
    },
  },
  /** Бубен под рукой. */
  drum: {
    sec: 0.9,
    notes: [50],
    make(s) {
      tone(s, { dur: 0.7, a: 0.004, d: 0.14, g: 0.6, f: [122, 74], h: [1, 0.35, 0.18] });
      modes(
        s,
        [
          [186, 0.3, 1],
          [247, 0.2, 0.6],
          [330, 0.14, 0.4],
        ],
        0.16,
        0,
        0.5,
      );
      hiss(s, { d: 0.02, g: 0.08, f: 520 });
    },
  },
} satisfies Record<string, Inst>;
export type InstName = keyof typeof INST;
export const keyOf = (i: InstName, n: number) => `${i}${n}`;
export const nearest = (i: InstName, n: number) => INST[i].notes.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
export const INSTRUMENTS: Record<string, Recipe> = {};
for (const [name, o] of Object.entries(INST) as [InstName, Inst][])
  for (const n of o.notes) INSTRUMENTS[keyOf(name, n)] = { sec: o.sec, lv: -20, sr: SR, make: s => o.make(s, hz(n)) };
