// Звуки решений: мана, стройка, волна, падение замка, интерфейс, редкие голоса долины.
import { crackle, hiss, modes, span, tone, type Mode, type Recipe, type Take } from './dsp';
/** Голос маны: мягкое стекло. */
export const glass = (f: number, t60: number): Mode[] => [
  [f, t60, 1],
  [f * 1.002, t60 * 0.9, 0.5],
  [f * 2, t60 * 0.6, 0.22],
  [f * 3.01, t60 * 0.35, 0.08],
];
const D5 = 587.33,
  F5 = 698.46,
  A5 = 880,
  D6 = 1174.7,
  F6 = 1396.9,
  A6 = 1760;
const stone = (s: Take, at: number, g: number) => {
  const k = span(s.r, 0.9, 1.12);
  tone(s, { at, dur: 0.22, a: 0.002, d: 0.05, g: g * 0.8, f: [140 * k, 72], h: [1, 0.35] });
  modes(
    s,
    [
      [230 * k, 0.13, 1],
      [410 * k, 0.09, 0.6],
      [820 * k, 0.05, 0.35],
    ],
    g * 0.7,
    at,
    0.3,
  );
  crackle(s, { at: at + 0.01, dur: 0.15, rate: 70, g: g * 0.6, f: [500, 2200], len: [0.001, 0.005], shape: k => 1 - k });
};
function* horn(s: Take, at: number, dur: number, f: number, g: number): Generator<void> {
  for (const [k, a] of [
    [1, 1],
    [1.004, 0.6],
    [0.5, 0.4],
  ]) {
    tone(s, {
      at,
      dur,
      a: 0.16,
      rel: Math.min(0.5, dur * 0.4),
      g: g * a,
      f: t => f * k * (1 - 0.05 * Math.exp(-t / 0.05)) * (1 + 0.004 * Math.sin(t * 31) * Math.min(1, t)),
      h: [1, 0.75, 0.55, 0.4, 0.22, 0.12, 0.06],
    });
    yield;
  }
  hiss(s, { at, dur, a: 0.1, rel: 0.3, g: g * 0.12, f: f * 3, q: 0.8 });
}
export const PLAY = {
  // ——— мана
  /** Башня голодна: две стеклянные ноты вниз, вторая не дотягивает. */
  hungry: {
    sec: 0.9,
    lv: -27,
    n: 2,
    make(s, i) {
      const k = i ? 0.8909 : 1;
      tone(s, { dur: 0.3, a: 0.02, d: 0.13, g: 0.3, f: [A5 * k, A5 * k * 0.985], h: [1, 0, 0.18] });
      tone(s, { at: 0.2, dur: 0.55, a: 0.02, d: 0.16, g: 0.3, f: [622 * k, 575 * k], h: [1, 0, 0.22] });
      hiss(s, { at: 0.18, a: 0.08, d: 0.1, dur: 0.5, g: 0.02, f: 1800 });
    },
  },
  /** Луч поворачивается: 0.6 с подъёма, разрешает его lock. */
  turn: {
    sec: 0.72,
    lv: -28,
    n: 3,
    make(s, i) {
      const k = [1, 1.122, 0.944][i],
        shiver = (t: number) => 0.75 + 0.25 * Math.sin(t * 140);
      tone(s, { dur: 0.7, a: 0.2, rel: 0.2, g: 0.2, f: [392 * k, A5 * k], h: [1, 0.25, 0.1], mod: shiver });
      tone(s, { dur: 0.7, a: 0.3, rel: 0.2, g: 0.1, f: [590 * k, 1322 * k], h: [1, 0.1], mod: shiver });
      hiss(s, { dur: 0.7, a: 0.3, rel: 0.2, g: 0.05, f: 900, to: 2800, q: 1.4 });
    },
  },
  lock: {
    sec: 1,
    lv: -22,
    n: 2,
    make(s, i) {
      hiss(s, { d: 0.006, g: 0.05, f: 1500 });
      modes(s, glass(D6, 0.9), 0.2, 0, 0.3);
      modes(s, glass(i ? A6 : A5, 0.7), 0.12, 0.035, 0.3);
      tone(s, { dur: 0.45, a: 0.02, d: 0.12, g: 0.13, f: 293.7, h: [1, 0.5, 0.2] });
    },
  },
  // ——— хозяйство
  built: {
    sec: 1.1,
    lv: -19,
    n: 3,
    make(s) {
      stone(s, 0, 0.6);
      stone(s, span(s.r, 0.1, 0.14), 0.45);
      modes(s, glass(D5, 0.6), 0.13, 0.22, 0.3);
      modes(s, glass(A5, 0.7), 0.13, 0.31, 0.3);
    },
  },
  upgraded: {
    sec: 1.4,
    lv: -19,
    n: 2,
    make(s, i) {
      stone(s, 0, 0.3);
      [D5, A5, D6, i ? A6 : F6].forEach((f, q) => modes(s, glass(f, 0.6 + q * 0.15), 0.15, 0.05 + q * 0.085, 0.3));
      hiss(s, { at: 0.05, a: 0.3, d: 0.12, dur: 0.9, g: 0.025, f: 1600, to: 4200 });
    },
  },
  /** Починка: три удара молотка по камню. */
  repaired: {
    sec: 0.6,
    lv: -23,
    n: 3,
    make(s) {
      for (const [at, g] of [
        [0, 0.8],
        [span(s.r, 0.13, 0.16), 0.6],
        [span(s.r, 0.29, 0.33), 1],
      ]) {
        const k = span(s.r, 0.93, 1.08);
        modes(
          s,
          [
            [540 * k, 0.09, 1],
            [1130 * k, 0.07, 0.6],
            [1870 * k, 0.04, 0.3],
          ],
          0.3 * g,
          at,
          0.2,
        );
        crackle(s, { at: at + 0.01, dur: 0.09, rate: 80, g: 0.25 * g, f: [600, 2200], len: [0.001, 0.004], shape: q => 1 - q });
      }
    },
  },
  /** Источник сильнее: широкий вдох и аккорд. */
  source: {
    sec: 2.4,
    lv: -17,
    *make(s) {
      for (const f of [146.8, 220, 293.7, 440]) {
        tone(s, { dur: 1.9, a: 0.45, d: 0.7, rel: 0.6, g: 0.1, f: [f * 0.97, f], h: [1, 0.4, 0.2, 0.08] });
        yield;
      }
      hiss(s, { a: 0.45, d: 0.25, dur: 1.7, g: 0.05, f: 500, to: 2600 });
      [D5, F5, A5, D6, A6].forEach((f, q) => modes(s, glass(f, 1.1), 0.11, 0.32 + q * 0.09, 0.3));
    },
  },
  /** Новый кристалл на стене. */
  crystal: {
    sec: 1.6,
    lv: -19,
    make(s) {
      stone(s, 0, 0.25);
      [A5, D6, A6].forEach((f, q) => modes(s, glass(f, 1.2), 0.15, 0.06 + q * 0.13, 0.25));
    },
  },
  sold: {
    sec: 0.8,
    lv: -23,
    make(s) {
      modes(s, glass(A5, 0.4), 0.14, 0, 0.3);
      modes(s, glass(D5, 0.5), 0.14, 0.11, 0.3);
      crackle(s, { at: 0.08, dur: 0.5, rate: 110, g: 0.5, f: [350, 1800], len: [0.001, 0.006], shape: k => 1 - k });
      stone(s, 0.2, 0.25);
    },
  },
  // ——— волна
  /** Далёкий рог: ре — ля. */
  wave: {
    sec: 2.7,
    lv: -15,
    *make(s) {
      yield* horn(s, 0, 0.75, 146.8, 0.16);
      yield;
      yield* horn(s, 0.62, 1.95, 220, 0.18);
    },
  },
  /** Отбились: тёплый ре мажор. */
  calm: {
    sec: 3,
    lv: -19,
    *make(s) {
      for (const f of [146.8, 220, 293.7, 370]) {
        tone(s, { dur: 2.8, a: 0.35, d: 0.9, rel: 0.9, g: 0.08, f, h: [1, 0.35, 0.14, 0.05] });
        yield;
      }
      [293.7, 440, D5, 740, A5].forEach((f, q) => modes(s, glass(f, 1.7), 0.12, q * 0.13, 0.35));
    },
  },
  /** Падение, 5 секунд, по часам src/fx/scenes.ts: кристаллы гаснут с 0.15 с через 0.22 с → источник втягивает ману с 0.9 с
   * → вырывается на 2.1 с → осыпь и последняя нота. */
  fall: {
    sec: 5.1,
    lv: -12,
    *make(s) {
      const B = 2.1;
      for (const [q, f] of [D6, 1046.5, A5, F5, D5].entries()) {
        const at = 0.15 + q * 0.22;
        modes(s, glass(f, 0.7), 0.3, at, 0.3);
        tone(s, { at, dur: 0.4, a: 0.01, d: 0.11, g: 0.14, f: [f, f * 0.62], h: [1, 0, 0.15] });
      }
      yield;
      hiss(s, { t: 'lp', dur: B + 0.05, a: 1.7, rel: 0.1, g: 0.2, f: 140, to: 520 });
      yield;
      for (const k of [1, 1.4983, 2.003])
        tone(s, { at: 0.9, dur: 1.22, a: 0.9, rel: 0.05, g: 0.13, f: [146.8 * k, 620 * k], h: [1, 0.35, 0.15] });
      hiss(s, { at: 0.9, dur: 1.22, a: 1, rel: 0.05, g: 0.17, f: 500, to: 4200, q: 1 });
      yield;
      tone(s, { at: B, dur: 1.5, a: 0.004, d: 0.38, g: 0.75, f: [112, 34], h: [1, 0.5, 0.28, 0.12] });
      yield;
      hiss(s, { at: B, t: 'lp', a: 0.003, d: 0.24, dur: 1.5, g: 0.5, f: 2600, to: 180 });
      modes(
        s,
        [
          [155.6, 1.8, 1],
          [233, 1.5, 0.8],
          [311, 1.2, 0.6],
          [466, 0.8, 0.4],
        ],
        0.22,
        B,
        0.4,
      );
      yield;
      // столб маны держится над донжоном и тает
      for (const f of [D5, A5, D6]) tone(s, { at: B, dur: 2.3, a: 0.05, d: 0.7, rel: 0.8, g: 0.07, f: [f, f * 0.94], h: [1, 0.2] });
      yield;
      crackle(s, { at: B + 0.03, dur: 2, rate: 120, g: 0.95, f: [220, 1700], len: [0.002, 0.012], shape: k => (1 - k) ** 1.4 });
      for (const at of [0.35, 0.62, 1]) stone(s, B + at, 0.4 * (1.7 - at));
      yield;
      modes(
        s,
        [
          [293.7, 3, 1],
          [440, 2.2, 0.35],
          [587.3, 1.6, 0.2],
        ],
        0.3,
        3,
        0.4,
      );
    },
  },
  // ——— интерфейс: коротко, без отзвука
  tap: {
    sec: 0.09,
    lv: -28,
    n: 3,
    make(s, i) {
      const k = [1, 1.07, 0.94][i];
      modes(
        s,
        [
          [620 * k, 0.05, 1],
          [1340 * k, 0.03, 0.5],
          [2300 * k, 0.015, 0.2],
        ],
        0.3,
        0,
        0.2,
      );
    },
  },
  open: {
    sec: 0.35,
    lv: -27,
    make(s) {
      modes(s, glass(D5, 0.22), 0.15, 0, 0.35);
      modes(s, glass(A5, 0.25), 0.15, 0.06, 0.35);
    },
  },
  close: {
    sec: 0.35,
    lv: -28,
    make(s) {
      modes(s, glass(A5, 0.18), 0.15, 0, 0.35);
      modes(s, glass(D5, 0.22), 0.15, 0.06, 0.35);
    },
  },
  deny: {
    sec: 0.32,
    lv: -23,
    make(s) {
      for (const [at, f] of [
        [0, 233],
        [0.11, 185],
      ])
        tone(s, { at, dur: 0.14, a: 0.004, d: 0.04, g: 0.3, f: [f, f * 0.93], h: [1, 0.6, 0.35, 0.15] });
    },
  },
  pick: {
    sec: 0.4,
    lv: -26,
    n: 2,
    make(s, i) {
      hiss(s, { d: 0.004, g: 0.05, f: 1400 });
      modes(s, glass(i ? 1046.5 : D6, 0.3), 0.18, 0, 0.3);
    },
  },
  // ——— долина, изредка и далеко
  owl: {
    sec: 2,
    lv: -36,
    n: 2,
    make(s, i) {
      const f = i ? 340 : 370;
      for (const [at, dur] of i
        ? [
            [0, 0.45],
            [0.75, 0.16],
            [1, 0.6],
          ]
        : [
            [0, 0.22],
            [0.4, 0.75],
          ]) {
        tone(s, {
          at,
          dur,
          a: 0.06,
          rel: dur * 0.5,
          g: 0.3,
          f: t => f * (1 + 0.03 * Math.sin((Math.PI * t) / dur) + 0.004 * Math.sin(t * 38)),
          h: [1, 0.12, 0.05],
        });
        hiss(s, { at, dur, a: 0.06, rel: dur * 0.5, g: 0.02, f: 700 });
      }
    },
  },
  bird: {
    sec: 0.9,
    lv: -39,
    n: 3,
    make(s, i) {
      const f = [2300, 2700, 2050][i];
      for (let q = 0; q < 3 + i; q++)
        tone(s, {
          at: q * 0.15,
          dur: 0.12,
          a: 0.02,
          rel: 0.05,
          g: 0.2 * (1 - q * 0.15),
          f: [f * (1 - q * 0.05), f * (0.86 - q * 0.05)],
          h: [1, 0.06],
        });
    },
  },
} satisfies Record<string, Recipe>;
