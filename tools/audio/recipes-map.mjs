// Рецепты «Живой карты»: призма, обрыв луча, гром, болото и петли погоды. Уровни — в src/audio/levels.json.
import { A4, A5, A6, C6, CUPS, D4, D5, D6, D7, F6, K, glass, grit, ping, sing, span } from './bricks.mjs';
import { SR, bell, bend, cut, decay, drive, env, fade, hp, level, loop, lp, mix, norm, onset, rate, round, spin } from './dsp.mjs';
import { read } from './sources.mjs';
/** Железо призмы: лёгкая мачта и оправа. */
const iron = (kind, i, k = 1, t60 = 0.5) => fade(decay(norm(lp(rate(K(`impactMetal_${kind}`, i % 5), k), 5500)), t60), 0.0005, 0.06),
  /** Стекло оседает: нота съезжает с f до to за sec. */
  sink = (f, to, sec, i = 0) =>
    norm(
      bend(read(CUPS[i % 4]), sec, t => (f / 557) * (to / f) ** Math.min(1, t / (sec * 0.8))),
    ),
  /** [запись, начало, длина, где в ней вершина] — раскаты без близкого треска. */
  FAR = [
    ['clap', 4.55, 5, 0.55],
    ['distance', 5.7, 4.8, 0.8],
    ['roll', 4.4, 5.2, 1.4],
    ['floor11', 0, 4.8, 1],
  ],
  CROAK = [
    ['toad', 0.62, 0.27],
    ['pond', 0.02, 0.48],
    ['yunnan', 0.22, 0.46],
    ['yunnan', 1.62, 0.5],
  ],
  GLOP = [
    [5.6, 0.27],
    [6.27, 0.42],
    [14.54, 0.3],
    [13.12, 0.46],
  ];
export const MAP = {
  // ——— призма: железо и тонкое стекло, без камня башен
  relay_up: {
    n: 2,
    make: i =>
      mix(
        [iron('medium', i, 0.95), 0, 0.5],
        [fade(norm(lp(rate(K('impactWood_medium', i + 1), 1.2), 3000)), 0.0005, 0.06), 0.004, 0.45],
        [iron('light', i + 1, 1.05, 0.35), span(0.12, 0.15), 0.4],
        [iron('light', i + 3, 1.2, 0.3), span(0.23, 0.25), 0.3],
        [glass(D6, 0.9, i), 0.3, 0.55],
        [ping(D7, 0.6), 0.3, 0.1],
        [glass(A5, 0.9, i + 1), 0.3, 0.3],
      ).slice(0, Math.round(1.2 * SR)),
  },
  /** Кристалл лопнул, оправа падает на камни. */
  relay_down: {
    n: 2,
    make: i =>
      mix(
        [fade(decay(norm(onset(K('impactGlass_heavy', i + 1), 0.2)), 0.9), 0.0005, 0.1), 0, 0.9],
        [fade(decay(norm(lp(onset(cut(read('tile'), 0, 0.9), 0.1), 6000)), 0.8), 0.001, 0.2), 0.02, 0.5],
        [iron('heavy', i, 0.8, 0.7), 0.05, 0.6],
        [iron('medium', i + 2, 0.85, 0.5), span(0.3, 0.34), 0.45],
        [iron('light', i, 0.9, 0.35), span(0.52, 0.56), 0.3],
        [grit(0.5), 0.1, 0.25],
      ).slice(0, Math.round(1.15 * SR)),
  },
  /** Сняли: кристалл вынут, мачта сложена. */
  relay_off: {
    n: 1,
    make: () =>
      mix(
        [glass(D6, 0.5, 1), 0, 0.45],
        [glass(A5, 0.6, 2), 0.09, 0.45],
        [iron('light', 2, 1, 0.35), 0.17, 0.4],
        [iron('medium', 1, 0.9, 0.4), 0.3, 0.4],
      ).slice(0, Math.round(0.8 * SR)),
  },
  /** Луч впервые прошёл через призму: россыпь тонких бокалов, как радуга из стекла. */
  ring: {
    n: 2,
    make: i =>
      mix(
        ...[D6, F6, A6, i ? C6 * 2 : D7, i ? D7 : F6 * 2].map((f, q) => [lp(ping(f, 1), 5200), q * 0.055, 0.4 - q * 0.05]),
        [glass(D5, 1.1, i), 0, 0.3],
        [fade(norm(hp(cut(read('mark'), 0.3 + i * 0.3, 0.9), 1800)), 0.15, 0.6), 0.1, 0.07],
      ).slice(0, Math.round(1.15 * SR)),
  },
  /** Луч порвался: щелчок разряда, лопнувшая струна света съезжает вниз, искры. Ни с чем в бою не спутать. */
  cut: {
    n: 3,
    make(i) {
      const snap = fade(decay(norm(drive(hp(cut(read('igniter'), 1.105 + 0.3217 * (i * 2 + 2), 0.1), 600), 3)), 0.09), 0.0004, 0.03),
        arc = fade(decay(norm(bell(hp(onset(cut(read('arc'), [0.785, 1.6, 2.42][i] - 0.01, 0.3), 0.2, 0.002), 700), 2400, 8)), 0.2), 0.0005, 0.05),
        k = [1, 1.06, 0.95][i],
        whip = (f, to, sec, q) => fade(decay(drive(sink(f * k, to * k, sec, q), 2), sec * 2.2), 0.0015, sec * 0.35);
      return mix(
        [snap, 0, 0.9],
        [arc, 0, 0.55],
        [whip(A6 * 1.5, D5 * 0.9, 0.42, i), 0.004, 0.75],
        [whip(A6, A4 * 0.8, 0.62, i + 1), 0.012, 0.6],
        [lp(arc, 4000), span(0.17, 0.2), 0.22],
        [fade(decay(sing(D4, 0.55), 0.7), 0.05, 0.3), 0.12, 0.2],
      ).slice(0, Math.round(0.75 * SR));
    },
  },
  /** Луч упёрся в утёс: стекло глохнет о камень. */
  blocked: {
    n: 1,
    make: () =>
      mix(
        [fade(decay(lp(sink(D5, D5 * 0.84, 0.35, 1), 2600), 0.4), 0.002, 0.1), 0, 1],
        [fade(norm(hp(lp(rate(K('impactMining', 1), 1.05), 2600), 220)), 0.0005, 0.08), 0.05, 0.55],
      ).slice(0, Math.round(0.36 * SR)),
  },
  // ——— погода и болото
  /** Дальний раскат: нарастает, без треска; 200–500 Гц подняты, чтобы не пропал в телефоне. */
  thunder: {
    n: 4,
    make(i) {
      const [n, at, sec, top] = FAR[i];
      return env(norm(level(bell(lp(lp(hp(cut(read(n), at, sec), 70), 900), 1400), 320, 6, 0.7), 0.4, 0.5)), [
        [0, 0],
        [top * 0.5, 0.45],
        [top, 0.9],
        [sec * 0.5, 0.8],
        [sec, 0],
      ]);
    },
  },
  frog: {
    n: 4,
    make(i) {
      const [n, at, sec] = CROAK[i];
      return fade(norm(lp(hp(hp(cut(read(n), at, sec), 260), 260), 2400)), 0.02, 0.06);
    },
  },
  /** Пузырь в жиже: булькнуло низко и глухо. */
  bubble: {
    n: 4,
    make(i) {
      const [at, sec] = GLOP[i];
      return fade(norm(lp(hp(rate(cut(read('gurgle'), at, sec), 0.72), 120), 1500)), 0.006, 0.08);
    },
  },
};
/** Петли в один канал: игра ведёт каждую двумя голосами с разной скоростью, поэтому рисунок не повторяется. Заметных событий в них быть не должно. */
export const MAP_BEDS = {
  /** Дождь по траве и за окном; отдельные громкие капли прижаты. */
  rain: {
    make() {
      const S = 10,
        grass = loop(level(hp(read('grassrain'), 300), 0.03, 0.55), 2, S, 2.5),
        fine = loop(level(hp(read('windowrain'), 900), 0.03, 0.6), 7, S, 2.5);
      return round(mix([norm(grass), 0, 0.5], [norm(spin(fine, 3)), 0, 0.5]), d => lp(d, 7500));
    },
  },
  /** Спокойная река, поверх негромко ручей. */
  water: {
    make() {
      const S = 9,
        river = loop(level(hp(read('river'), 220), 0.08, 0.6), 12, S, 2.5),
        creek = loop(level(hp(lp(read('creek'), 3200), 350), 0.05, 0.5), 12, S, 2.5);
      return mix([norm(river), 0, 0.5], [norm(spin(creek, 4)), 0, 0.4]);
    },
  },
  /** Сухая трава и тростник: шорох без гула. */
  reeds: {
    make() {
      const S = 7,
        a = loop(level(hp(hp(read('reeds'), 500), 500), 0.12, 0.6), 0.6, S, 2),
        b = loop(level(hp(hp(read('leaves'), 1000), 1000), 0.08, 0.7), 9, S, 2);
      return mix([norm(a), 0, 0.6], [norm(b), 0, 0.4]);
    },
  },
};
