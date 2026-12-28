// Бесшовные петли: ветер, сверчки, гул источника, топот толпы, горящая земля.
import { bed, crackle, drone, hiss, span, tone, wob, type Recipe } from './dsp';
const LOW = 22050;
export const BEDS = {
  wind: {
    sec: 11,
    lv: -42,
    sr: LOW,
    wrap: true,
    *make(s) {
      const a = wob(s.r, 0.36, 11),
        b = wob(s.r, 0.55, 11);
      yield* bed(s, { g: 0.12, t: 'lp', f: 260, mod: t => 1 + 0.45 * a(t) });
      yield* bed(s, { g: 0.05, f: 620, q: 0.8, mod: t => 0.75 + 0.6 * b(t) });
      // листва
      yield* bed(s, { g: 0.014, f: 2900, q: 0.6, mod: t => 0.6 + 0.55 * b(t) });
    },
  },
  crickets: {
    sec: 9,
    lv: -47,
    wrap: true,
    *make(s) {
      for (const [f, every, g, from] of [
        [4150, 0.92, 0.1, 0],
        [4620, 1.29, 0.055, 0.4],
        [3820, 1.5, 0.04, 0.8],
      ]) {
        const n = Math.round(9 / every);
        for (let i = 0; i < n; i++) {
          if (s.r() < 0.22) continue;
          const at = from + (i * 9) / n + s.r() * 0.05;
          for (let q = 0; q < 4; q++)
            tone(s, { at: at + q * 0.048, dur: 0.034, a: 0.01, rel: 0.014, g: g * (0.6 + q * 0.13), f: f * span(s.r, 0.995, 1.005) });
        }
        yield;
      }
    },
  },
  hum: {
    sec: 8,
    lv: -40,
    sr: LOW,
    wrap: true,
    *make(s) {
      const w = wob(s.r, 0.5, 8);
      yield* drone(
        s,
        [
          [146.8, 1],
          [147.2, 0.6],
          [220.1, 0.6],
          [293.7, 0.45],
          [294.2, 0.3],
          [440.2, 0.16],
          [587, 0.08],
        ],
        0.05,
        t => 1 + 0.25 * w(t),
      );
    },
  },
  horde: {
    sec: 7,
    lv: -34,
    sr: LOW,
    wrap: true,
    *make(s) {
      for (let i = 0; i < 95; i++) {
        const at = (i / 95) * 7 + s.r() * 0.05,
          g = span(s.r, 0.08, 0.3);
        tone(s, { at, dur: 0.12, a: 0.004, d: 0.03, g, f: [span(s.r, 110, 165), 70], h: [1, 0.5, 0.2] });
        hiss(s, { at, d: 0.018, g: g * 0.35, f: span(s.r, 350, 800) });
        if (i % 16 === 15) yield;
      }
      crackle(s, { dur: 7, rate: 5, g: 0.12, f: [1400, 2600], len: [0.006, 0.02], q: 5 });
    },
  },
  burn: {
    sec: 6,
    lv: -36,
    sr: LOW,
    wrap: true,
    *make(s) {
      const w = wob(s.r, 2.5, 6);
      yield* bed(s, { g: 0.09, t: 'lp', f: 420, mod: t => 1 + 0.4 * w(t) });
      crackle(s, { dur: 6, rate: 22, g: 0.55, f: [600, 2600], len: [0.001, 0.007] });
    },
  },
} satisfies Record<string, Recipe>;
export type BedName = keyof typeof BEDS;
