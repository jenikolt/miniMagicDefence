// Рецепты: из каких записей и слоёв собран каждый звук. Имена записей — в sources.mjs, уровни громкости — в src/audio/levels.json.
import {
  SR,
  bell,
  bend,
  cut,
  decay,
  drive,
  env,
  fade,
  hp,
  level,
  loop,
  lp,
  mix,
  norm,
  onset,
  pitch,
  rate,
  reverse,
  round,
  scatter,
  spin,
} from './dsp.mjs';
import { read } from './sources.mjs';
/** Случай с зерном: сборка повторяется до байта. */
let seed = 1;
const r = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646,
  span = (a, b) => a + (b - a) * r(),
  pick = l => l[Math.floor(r() * l.length)];
// ——— высоты: ре минор, как в музыке
const D3 = 146.83,
  A3 = 220,
  D4 = 293.66,
  A4 = 440,
  D5 = 587.33,
  F5 = 698.46,
  G5 = 783.99,
  A5 = 880,
  C6 = 1046.5,
  D6 = 1174.7,
  F6 = 1396.9,
  A6 = 1760,
  C7 = 2093,
  D7 = 2349.3,
  E7 = 2637,
  F7 = 2793.8;
// ——— кирпичики
const K = (n, i) => read(`impact/${n}_00${i}`),
  known = new Map(),
  /** Запись, подстроенная к ноте; основной тон измерен один раз. */
  note = (n, lo, hi, f) => {
    if (!known.has(n)) known.set(n, pitch(read(n), lo, hi, 0.05, 0.5));
    return rate(read(n), f / known.get(n));
  },
  CUPS = ['cup1', 'cup2', 'cup3', 'cup4'];
/** Мягкое стекло — голос маны: бокал, у которого звон деревянной палочки приглушён. */
const glass = (f, t60, i = 0) => fade(decay(lp(norm(cut(note(CUPS[i % 4], 500, 600, f), 0, t60 * 1.3)), f * 3.2), t60), 0.004, 0.06),
  /** Звонкое стекло — удар по тонкому бокалу. */
  ping = (f, t60) => fade(decay(norm(cut(note('glassD6', 1100, 1250, f), 0, t60 * 1.3)), t60), 0.0005, 0.05),
  /** Поющий бокал: палец по краю. */
  sing = (f, sec, from = 1) => norm(cut(note('rubbed', 440, 500, f), (from * known.get('rubbed')) / f, sec)),
  /** Камень о камень. */
  stone = (i, k = 1) =>
    mix(
      [fade(rate(norm(K('impactPlate_medium', i % 5)), 0.85 * k), 0.0005, 0.08), 0, 0.8],
      [fade(rate(norm(K('impactMining', i % 5)), 1.25 * k), 0.0005, 0.1), 0, 0.5],
    ),
  /** Осыпь: камни в ведре, без гула самого ведра. */
  rubble = (from, sec, k = 0.7) => norm(hp(rate(cut(read('rocks'), from, sec * k), k), 260)),
  /** Крошка: быстро стихающий кусок осыпи. */
  grit = (sec, k = 1.1) => decay(fade(rubble(span(0.1, 2.6), sec, k), 0.01, sec * 0.5), sec),
  /** Треск огня: отдельные щелчки углей. */
  pop = () => {
    const [n, at] = pick([
      ['embers', 0.51],
      ['embers', 1.59],
      ['embers', 3.82],
      ['embers', 4.79],
      ['embers', 6.22],
      ['embers', 7.9],
      ['bbq', 1.65],
      ['bbq', 3.16],
      ['bbq', 9.47],
    ]);
    return fade(norm(hp(cut(read(n), at - 0.002, 0.05), 500)), 0.001, 0.035);
  };
// ——— бой
const ARC = [0.785, 1.055, 1.6, 1.9, 2.42, 3.05],
  SPARK = [A5, G5, F5, C6, D5, A5],
  FROST = [D7, E7, C7, F7, D7],
  FLAME = [
    ['combust', 0.36, 1.1, 1.15],
    ['firepass', 0.95, 1, 1.35],
    ['fireball', 0.05, 1, 1.25],
    ['gaslit', 1.72, 0.9, 1],
    ['fireball', 0.2, 1, 1.5],
  ];
export const RECIPES = {
  /** Искра: дуга сварки, перед ней щелчок разряда поджига, в хвосте короткая нота наковальни. */
  spark: {
    n: 6,
    make(i) {
      const arc = onset(cut(read('arc'), ARC[i] - 0.01, 0.4), 0.2, 0.002),
        crack = cut(read('igniter'), 1.105 + 0.3217 * (i * 3 + 1), 0.12);
      return lp(
        mix(
          [fade(decay(drive(norm(bell(hp(arc, 280), 900, 7)), 3), 0.3, 0.05), 0.0006, 0.08), 0, 0.8],
          [fade(decay(norm(lp(hp(crack, 500), 5200)), 0.12), 0.0005, 0.04), 0, 0.8],
          [fade(decay(norm(lp(hp(crack, 500), 4200)), 0.1), 0.0005, 0.04), span(0.05, 0.08), 0.4],
          [lp(ping(SPARK[i], 0.4), SPARK[i] * 2.2), 0.006, 0.3],
        ),
        4600,
      );
    },
  },
  /** Пламя: вспышка газа и костра, следом несколько щелчков углей. */
  flame: {
    n: 5,
    make(i) {
      const [n, at, sec, k] = FLAME[i],
        body = onset(norm(rate(cut(read(n), at, sec * k), k)), 0.2, 0.004);
      return mix(
        [
          fade(
            env(norm(drive(bell(hp(body, 110), 620, 9, 0.7), 1.6)), [
              [0, 0.5],
              [0.05, 1],
              [0.35, 0.8],
              [0.85, 0],
            ]),
            0.012,
            0.25,
          ),
          0,
          1,
        ],
        ...[0.16, 0.27, 0.4, 0.52].map(t => [lp(pop(), 3500), t + span(-0.04, 0.04), span(0.05, 0.16)]),
      );
    },
  },
  /** Стужа: три тонких бокала, льдинка о стекло. */
  frost: {
    n: 5,
    make(i) {
      const f = FROST[i],
        gap = span(0.03, 0.055);
      return lp(
        mix(
          [ping(f, 0.9), 0, 0.6],
          [ping(f * 1.3348, 0.65), gap, 0.32],
          [ping(f * 0.749, 0.75), gap * 2.3, 0.3],
          [fade(decay(norm(hp(cut(read('icecup'), 0.23 + 0.005 * i, 0.4), 1800)), 0.3), 0.001, 0.1), 0.004, 0.1],
        ),
        6500,
      );
    },
  },
  die_infantry: {
    n: 5,
    make: i =>
      mix(
        [fade(norm(lp(rate(onset(K('impactPunch_medium', i), 0.15), 1.25), 2500)), 0.001, 0.08), 0, 0.6],
        [fade(norm(rate(K('impactWood_light', i), span(0.85, 1.05))), 0.0005, 0.05), 0.015, 0.35],
        [grit(0.36), 0.03, 0.5],
        [ping(pick([D7, C7, A6]), 0.35), 0.06, 0.09],
      ),
  },
  die_pack: {
    n: 5,
    make: i =>
      mix(
        [fade(decay(norm(hp(cut(onset(read(`rpg/cloth${(i % 4) + 1}`), 0.2), 0, 0.27), 250)), 0.4), 0.002, 0.12), 0, 0.4],
        [fade(norm(rate(K('impactGeneric_light', i), span(1.1, 1.35))), 0.0005, 0.03), 0.004, 0.4],
        [fade(norm(rate(K('impactGeneric_light', (i + 2) % 5), span(1.35, 1.6))), 0.0005, 0.03), 0.06, 0.25],
        [grit(0.26, 1.4), 0.03, 0.4],
      ).slice(0, Math.round(0.36 * SR)),
  },
  /** Панцирник: котелок и лист железа о камень. */
  die_armor: {
    n: 4,
    make: i =>
      mix(
        [fade(decay(norm(onset(read(`rpg/metalPot${(i % 3) + 1}`), 0.3)), 0.9), 0.001, 0.2), 0, 0.6],
        [fade(norm(rate(K('impactPlate_heavy', i), 0.9)), 0.0005, 0.08), 0, 0.7],
        [fade(decay(lp(norm(cut(read('forge'), 0, 0.7)), 3800), 0.5), 0.0005, 0.1), span(0.09, 0.14), 0.25],
        [grit(0.45, 0.9), 0.06, 0.4],
      ).slice(0, Math.round(0.95 * SR)),
  },
  hit: {
    n: 5,
    make: i =>
      mix(
        [stone(i, span(1, 1.15)), 0, 1],
        [fade(norm(K('impactWood_medium', i)), 0.0005, 0.05), 0.004, 0.35],
        [grit(0.3), 0.03, 0.3],
      ).slice(0, Math.round(0.5 * SR)),
  },
  /** Удар по замку: большой барабан, кулак по бетону, камень и осыпь; средние частоты слышны и в телефоне. */
  castle: {
    n: 3,
    make: i =>
      mix(
        [fade(decay(norm(read(`drum${(i % 2) + 1}`)), 1.1), 0.0005, 0.3), 0, 0.28],
        [fade(norm(bell(rate(cut(onset(read('slam'), 0.2), 0, 1), 0.85 + i * 0.06), 620, 11)), 0.0005, 0.3), 0, 0.85],
        [fade(norm(bell(rate(K('impactPlate_heavy', i + 1), 0.62), 750, 9)), 0.0005, 0.1), 0.004, 1],
        [fade(norm(rate(K('impactMining', i), 0.8)), 0.0005, 0.2), 0.006, 0.8],
        [decay(fade(rubble(0.4 + i * 0.7, 1, 0.75), 0.03, 0.4), 1), 0.08, 0.3],
      ).slice(0, Math.round(1.5 * SR)),
  },
  /** Набат: церковный колокол, два удара. */
  bell: {
    n: 1,
    make() {
      const k = D5 / pitch(read('church'), 880, 940, 3.8, 0.8),
        one = at => norm(hp(rate(cut(read('church'), at, 1.75), k), 170));
      return mix([fade(decay(one(3.69), 3.2), 0.001, 0.8), 0, 1], [fade(decay(one(5.88), 3.2), 0.001, 0.9), 0.55, 0.8]);
    },
  },
  /** Башня рухнула: камни, разбитое стекло, мана вытекает нотой вниз. */
  broken: {
    n: 2,
    make: i =>
      mix(
        [fade(decay(norm(read('drum2')), 0.8), 0.0005, 0.3), 0, 0.6],
        ...[0, 0.13, 0.25, 0.43].map((t, q) => [stone(q + i * 2, 0.75 + 0.07 * q), t, 0.9 * (1 - t)]),
        [
          fade(
            env(rubble(0.3 + i * 1.3, 1.6, 0.62), [
              [0, 0.6],
              [0.3, 1],
              [1.6, 0],
            ]),
            0.02,
            0.3,
          ),
          0.03,
          0.55,
        ],
        [fade(decay(norm(lp(cut(read('tile'), 0, 1.2), 5000)), 1), 0.001, 0.3), 0.05, 0.3],
        [
          fade(
            decay(
              bend(norm(read('cup1')), 1.2, t => (A5 / 557) * 0.375 ** (t / 1.1)),
              1.6,
            ),
            0.05,
            0.4,
          ),
          0.1,
          0.22,
        ],
      ).slice(0, Math.round(1.75 * SR)),
  },
  // ——— мана
  hungry: {
    n: 2,
    make(i) {
      const k = i ? 0.8909 : 1,
        sag = (f, to, sec) =>
          fade(
            decay(
              lp(
                bend(norm(read(CUPS[i + 1])), sec, t => (f / 557) * (to / f) ** (t / sec)),
                f * 3,
              ),
              sec * 1.6,
            ),
            0.012,
            0.12,
          );
      return mix([sag(A5 * k, A5 * k * 0.985, 0.4), 0, 0.8], [sag(622 * k, 575 * k, 0.75), 0.2, 0.9]);
    },
  },
  /** Луч поворачивается: поющий бокал поднимается 0.6 с, рядом шорох колокольчиков. */
  turn: {
    n: 3,
    make(i) {
      const k = [1, 1.122, 0.944][i],
        up = (a, b, from) => norm(bend(cut(read('rubbed'), from), 0.72, t => (a / 468.6) * (b / a) ** Math.min(1, t / 0.6)));
      return fade(
        mix(
          [up(392 * k, A5 * k, 1 + i * 2), 0, 0.8],
          [lp(up(590 * k, 1322 * k, 3 + i), 5000), 0, 0.25],
          [
            env(norm(hp(cut(read('mark'), 0.4 + i * 0.25, 0.7), 1500)), [
              [0, 0],
              [0.55, 1],
              [0.7, 0],
            ]),
            0,
            0.12,
          ],
        ),
        0.18,
        0.16,
      );
    },
  },
  lock: {
    n: 2,
    make: i =>
      mix(
        [glass(D6, 1.4, i), 0, 0.8],
        [ping(D6, 0.5), 0, 0.12],
        [glass(i ? A6 : A5, 1.1, i + 1), 0.035, 0.5],
        [glass(D4, 0.9, i + 2), 0, 0.4],
      ),
  },
  // ——— хозяйство
  built: {
    n: 3,
    make: i =>
      mix(
        [stone(i, 0.9), 0, 0.9],
        [stone(i + 1, 1), span(0.11, 0.14), 0.7],
        [grit(0.3), 0.14, 0.2],
        [glass(D5, 1, i), 0.24, 0.45],
        [glass(A5, 1.1, i + 1), 0.33, 0.45],
      ),
  },
  upgraded: {
    n: 2,
    make: i =>
      mix(
        [stone(i + 2, 1.05), 0, 0.45],
        ...[D5, A5, D6, i ? A6 : F6].map((f, q) => [glass(f, 1 + q * 0.15, q + i), 0.05 + q * 0.085, 0.5]),
        [
          fade(
            env(norm(hp(cut(read('mark'), 0.3, 1.2), 1500)), [
              [0, 0.2],
              [0.5, 1],
              [1.2, 0],
            ]),
            0.05,
            0.3,
          ),
          0.08,
          0.09,
        ],
      ),
  },
  /** Починка: молоток по камню. */
  repaired: {
    n: 3,
    make(i) {
      const at = [
        [1.5, 1.73, 2.2],
        [2.58, 2.94, 3.81],
        [4.78, 5.1, 5.44],
      ][i];
      return mix(
        ...[0, span(0.14, 0.17), span(0.3, 0.34)].flatMap((t, q) => [
          [fade(norm(lp(hp(rate(cut(read('chisel'), at[q] - 0.004, 0.13), 0.62), 250), 3800)), 0.001, 0.07), t, [0.4, 0.3, 0.5][q]],
          [fade(norm(rate(K('impactWood_light', q + i), 1.05)), 0.0005, 0.06), t, [0.55, 0.4, 0.7][q]],
        ]),
      );
    },
  },
  /** Источник сильнее: поющие бокалы дышат аккордом, сверху россыпь. */
  source: {
    n: 1,
    make: () =>
      mix(
        ...[D4, A4, D5].map((f, q) => [fade(lp(sing(f, 2.1, 1 + q), f * 5), 0.5, 0.9), 0, [0.45, 0.4, 0.25][q]]),
        ...[D5, F5, A5, D6, A6].map((f, q) => [glass(f, 1.8, q), 0.32 + q * 0.09, 0.42]),
        [fade(norm(hp(cut(read('mark'), 0.2, 2), 1500)), 0.3, 1), 0.2, 0.1],
      ),
  },
  crystal: {
    n: 1,
    make: () =>
      mix([stone(1, 1.2), 0, 0.35], ...[A5, D6, A6].map((f, q) => [glass(f, 1.7, q), 0.06 + q * 0.13, 0.5]), [ping(D7, 0.6), 0.34, 0.06]),
  },
  sold: {
    n: 1,
    make: () =>
      mix(
        [glass(A5, 0.7, 1), 0, 0.5],
        [glass(D5, 0.9, 2), 0.11, 0.5],
        [stone(3, 0.95), 0.2, 0.45],
        [
          fade(
            env(rubble(1.2, 0.6, 0.9), [
              [0, 1],
              [0.6, 0],
            ]),
            0.03,
            0.2,
          ),
          0.12,
          0.35,
        ],
      ),
  },
  // ——— волна
  /** Рог: валторна, ре — ля, под ней тромбон. */
  wave: {
    n: 1,
    make: () =>
      lp(
        mix(
          [
            env(norm(cut(read('hornD'), 0.02, 0.85)), [
              [0, 0.5],
              [0.12, 1],
              [0.6, 0.9],
              [0.84, 0],
            ]),
            0,
            0.8,
          ],
          [
            env(norm(cut(read('hornA'), 0.02, 2.05)), [
              [0, 0.5],
              [0.15, 0.9],
              [0.9, 1],
              [1.4, 0.7],
              [2.05, 0],
            ]),
            0.66,
            1,
          ],
          [
            env(norm(cut(read('trombone'), 0.05, 2)), [
              [0, 0],
              [0.4, 0.7],
              [1.2, 0.8],
              [2, 0],
            ]),
            0.66,
            0.22,
          ],
        ),
        3000,
      ),
  },
  /** Отбились: валторна тихо держит ре, колокольчики поднимаются по ре мажору. */
  calm: {
    n: 1,
    make: () =>
      mix(
        [fade(lp(norm(cut(read('hornSoft'), 0.3, 2.9)), 1200), 0.4, 1.4), 0, 0.3],
        [fade(sing(D5, 2.6), 0.6, 1.2), 0, 0.1],
        ...[D4, A4, D5, 739.99, A5].map((f, q) => [
          fade(decay(norm(cut(note('chime', 840, 920, f), 0, 2.6)), 2.8), 0.004, 0.4),
          q * 0.13,
          0.45,
        ]),
        ...[D5, 739.99, A5].map((f, q) => [glass(f, 2, q), 0.26 + q * 0.13, 0.3]),
      ).slice(0, Math.round(3.1 * SR)),
  },
  /** Падение, по часам src/fx/scenes.ts: кристаллы гаснут с 0.15 с через 0.22 с → источник втягивает ману с 0.9 с →
   * вырывается на 2.1 с → осыпь и последняя нота на 3 с. */
  fall: {
    n: 1,
    make() {
      const B = 2.1,
        suck = env(norm(bell(hp(reverse(cut(read('combust'), 0.42, 1.2)), 90), 500, 6)), [
          [0, 0],
          [0.8, 0.5],
          [1.18, 1],
          [1.2, 0],
        ]);
      return mix(
        ...[D6, C6, A5, F5, D5].map((f, q) => [
          fade(
            decay(
              bend(norm(read(CUPS[q % 4])), 0.8, t => (f / 557) * 0.6 ** Math.max(0, (t - 0.1) / 0.6)),
              1,
            ),
            0.003,
            0.15,
          ),
          0.15 + q * 0.22,
          0.36,
        ]),
        [suck, 0.9, 0.5],
        [
          env(norm(reverse(cut(rate(read('mark'), 0.8), 0.9, 1.2))), [
            [0, 0],
            [1.15, 1],
            [1.2, 0],
          ]),
          0.9,
          0.16,
        ],
        [
          env(norm(bend(cut(read('rubbed'), 2), 1.2, t => 0.6 * 4 ** (t / 1.2))), [
            [0, 0],
            [1.1, 1],
            [1.2, 0],
          ]),
          0.9,
          0.3,
        ],
        // удар
        [fade(decay(norm(read('drum1')), 2), 0.0005, 0.5), B, 0.9],
        [fade(norm(bell(rate(onset(read('slam'), 0.2), 0.6), 300, 7)), 0.0005, 0.8), B, 0.9],
        [fade(norm(bell(rate(cut(read('blast'), 0.04, 1.6), 0.7), 700, 4)), 0.001, 0.8), B, 0.8],
        [stone(2, 0.6), B, 0.8],
        [fade(norm(bell(cut(read('thunder'), 0.95, 2), 260, 8)), 0.05, 1.2), B + 0.05, 0.4],
        // осыпь
        [
          fade(
            env(rubble(0.1, 2.2, 0.55), [
              [0, 0.8],
              [0.4, 1],
              [2.2, 0],
            ]),
            0.03,
            0.8,
          ),
          B + 0.1,
          0.4,
        ],
        ...[0.35, 0.62, 1].map((t, q) => [stone(q + 1, 0.65 + q * 0.08), B + t, 0.5 * (1.5 - t)]),
        // столб маны держится над донжоном и тает
        ...[D5, A5].map((f, q) => [fade(lp(sing(f, 2.2, 1 + q), f * 4), 0.06, 1.8), B, 0.22]),
        [fade(decay(norm(note('chime', 840, 920, D4)), 3), 0.004, 0.6), 3, 0.4],
        [glass(D5, 2, 1), 3, 0.2],
      ).slice(0, Math.round(5.1 * SR));
    },
  },
  // ——— интерфейс: дерево и стекло, начало мгновенное
  tap: {
    n: 4,
    make: i =>
      fade(decay(norm(hp(lp(rate(K('impactWood_light', i), 1.35 + 0.08 * (i % 3)), 4200), 220)), 0.16), 0.0004, 0.04).slice(
        0,
        Math.round(0.13 * SR),
      ),
  },
  open: {
    n: 2,
    make: i =>
      mix(
        [fade(norm(hp(onset(read(i ? 'rpg/bookOpen' : 'rpg/handleSmallLeather'), 0.35), 180)), 0.001, 0.06), 0, 0.3],
        [glass(D5, 0.45, i), 0, 0.55],
        [glass(A5, 0.5, i + 1), 0.06, 0.55],
      ).slice(0, Math.round(0.45 * SR)),
  },
  close: {
    n: 2,
    make: i =>
      mix(
        [fade(norm(lp(onset(read(i ? 'rpg/bookPlace1' : 'rpg/bookClose'), 0.35), 3500)), 0.001, 0.08), 0, 0.3],
        [glass(A5, 0.35, i), 0, 0.5],
        [glass(D5, 0.45, i + 1), 0.06, 0.55],
      ).slice(0, Math.round(0.42 * SR)),
  },
  /** Нельзя: глухое дерево, два удара вниз. */
  deny: {
    n: 1,
    make: () =>
      mix(
        [fade(norm(rate(K('impactWood_medium', 1), 1.05)), 0.0005, 0.06), 0, 0.9],
        [fade(norm(rate(K('impactWood_medium', 2), 0.82)), 0.0005, 0.08), 0.11, 1],
      ).slice(0, Math.round(0.36 * SR)),
  },
  pick: {
    n: 2,
    make: i => mix([fade(norm(rate(K('impactWood_light', i + 1), 1.3)), 0.0004, 0.05), 0, 0.25], [glass(i ? C6 : D6, 0.55, i), 0, 0.7]),
  },
  // ——— долина
  owl: {
    n: 2,
    make: i =>
      env(
        norm(lp(hp(hp(cut(read('owl'), i ? 2.34 : 1.12, i ? 1.35 : 0.95), 260), 260), 1500)),
        i
          ? [
              [0, 0],
              [0.06, 1],
              [0.42, 1],
              [0.6, 0.15],
              [0.72, 1],
              [1.05, 0.7],
              [1.35, 0],
            ]
          : [
              [0, 0],
              [0.04, 1],
              [0.7, 1],
              [0.95, 0],
            ],
      ),
  },
  bird: {
    n: 3,
    make: i => fade(norm(hp(cut(read(`blackbird${i + 1}`), 0.02, [1.02, 1.3, 1.24][i]), 900)), 0.03, 0.15),
  },
};
// ——— петли. pair — отдаёт [левый, правый]
export const BEDS = {
  /** Ветер в пустом доме и листва; правый канал — та же петля со сдвигом на полкруга. */
  wind: {
    pair: true,
    make() {
      const a = loop(level(hp(read('howl'), 110), 0.6, 0.5), 0.1, 9, 1.9),
        leaves = loop(level(hp(read('leaves'), 1400), 0.4, 0.7), 8.6, 9, 1.4),
        w = i => 0.75 + 0.25 * Math.sin((2 * Math.PI * i) / (9 * SR) + 1) + 0.18 * Math.sin((4 * Math.PI * i) / (9 * SR)),
        ear = s =>
          norm(mix([norm(spin(a, s)).map((x, i) => x * w((i + s * SR) % (9 * SR))), 0, 0.8], [norm(spin(leaves, s * 1.3)), 0, 0.12]));
      return [ear(0), ear(4.3)];
    },
  },
  /** Сверчки: отдельные стрекотания трёх сверчков в тишине, далеко за ними — поле. */
  crickets: {
    pair: true,
    make() {
      const S = 9,
        far = loop(level(hp(hp(read('field'), 2600), 2600), 0.5, 0.7), 6, S, 1.5),
        near = [0.02, 1.0, 1.78, 3.15, 4.45].map(t => fade(norm(hp(hp(cut(read('lone'), t, 0.27), 2500), 2500)), 0.01, 0.03)),
        call = [read('chirp1'), read('chirp2')].map(d => fade(norm(hp(d, 2500)), 0.01, 0.03)),
        L = [],
        R = [];
      for (const [every, g, pan, make] of [
        [0.92, 0.5, 0.4, () => pick(near)],
        [1.8, 0.24, 0.85, () => call[0]],
        [2.25, 0.16, 0.6, () => rate(call[1], 0.93)],
      ])
        for (let i = 0; i < Math.round(S / every); i++) {
          if (r() < 0.22) continue;
          const d = make(),
            at = i * every + every * 0.4 * r(),
            k = g * span(0.7, 1);
          L.push([d, at, k * (1 - pan)]);
          R.push([d, at + 0.0004, k * pan]);
        }
      return [mix([scatter(S, L)], [norm(far), 0, 0.05]), mix([scatter(S, R)], [norm(spin(far, 4)), 0, 0.05])];
    },
  },
  /** Гул источника: поющие бокалы, замедленные на две октавы, — ре, ля, ре. */
  hum: {
    make() {
      const v = (n, base, f, from) => norm(loop(level(rate(read(n), f / base), 0.7, 0.6), from, 8, 2.5));
      // бокалы бьются друг с другом: выравниваем уже сведённое, по кругу, чтобы стык остался ровным
      const calm = d => level([...d, ...d, ...d], 0.16, 0.85).slice(d.length, d.length * 2);
      return round(
        mix(
          [v('rubbed', 468.6, D3, 2), 0, 0.6],
          [v('rubbed', 468.6, A3, 3), 0, 0.45],
          [v('rubbedD', 1183.1, D4, 4), 0, 0.4],
          [v('rubbedD', 1183.1, D5, 5), 0, 0.12],
        ),
        d => calm(hp(d, 90)),
      );
    },
  },
  /** Топот толпы: десятки настоящих шагов по траве и земле, под ними конский галоп, изредка звякает ремень. */
  horde: {
    make() {
      const S = 7,
        list = [],
        gallop = loop(level(hp(read('gallop'), 70), 0.4, 0.6), 0.5, 3.5, 1.2);
      for (let i = 0; i < 110; i++) {
        const boot = r() < 0.55,
          d = boot ? cut(read(`rpg/footstep0${Math.floor(r() * 10)}`), 0, 0.3) : cut(K('footstep_grass', Math.floor(r() * 5)), 0, 0.2);
        list.push([fade(norm(rate(d, span(0.7, 1))), 0.002, 0.04), (i / 110) * S + r() * 0.05, span(0.1, 0.4) * (boot ? 1 : 0.7)]);
      }
      for (let i = 0; i < 5; i++)
        list.push([fade(norm(hp(read(pick(['rpg/clothBelt', 'rpg/clothBelt2'])), 900)), 0.01, 0.1), (i + r() * 0.8) * 1.4, 0.05]);
      return round(scatter(S, [...list, [gallop, 0, 0.28], [gallop, 3.5, 0.28]]), d => lp(d, 4200));
    },
  },
  burn: {
    make() {
      const S = 7,
        body = norm(loop(level(hp(read('hearth'), 90), 0.4, 0.6), 3, S, 2));
      return mix(
        [body, 0, 0.55],
        [
          scatter(
            S,
            Array.from({ length: 34 }, () => [lp(pop(), 6000), r() * S, 0.06 + 0.4 * r() ** 3]),
          ),
        ],
      );
    },
  },
};
/** Каждый звук собирается со своим зерном: правка одного не меняет остальные. */
export const bake = (name, i) => {
  seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + i * 977 + 1;
  for (let k = 0; k < 5; k++) r();
  return (RECIPES[name] ?? BEDS[name]).make(i);
};
