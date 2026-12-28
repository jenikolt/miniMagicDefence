// Кирпичики рецептов: случай с зерном, ноты, стекло, камень, осыпь, угли. Из них собраны recipes.mjs и recipes-map.mjs.
import { SR, cut, decay, fade, hp, lp, mix, norm, pitch, rate } from './dsp.mjs';
import { read } from './sources.mjs';
/** Случай с зерном: сборка повторяется до байта. */
let seed = 1;
/** У каждого звука своё зерно: правка одного не меняет остальные. */
export const reseed = (name, i) => {
  seed = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + i * 977 + 1;
  for (let k = 0; k < 5; k++) r();
};
export const r = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646,
  span = (a, b) => a + (b - a) * r(),
  pick = l => l[Math.floor(r() * l.length)];
// ——— высоты: ре минор, как в музыке
export const D3 = 146.83,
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
export const K = (n, i) => read(`impact/${n}_00${i}`),
  known = new Map(),
  /** Запись, подстроенная к ноте; основной тон измерен один раз. */
  note = (n, lo, hi, f) => {
    if (!known.has(n)) known.set(n, pitch(read(n), lo, hi, 0.05, 0.5));
    return rate(read(n), f / known.get(n));
  },
  CUPS = ['cup1', 'cup2', 'cup3', 'cup4'];
/** Мягкое стекло — голос маны: бокал, у которого звон деревянной палочки приглушён. */
export const glass = (f, t60, i = 0) => fade(decay(lp(norm(cut(note(CUPS[i % 4], 500, 600, f), 0, t60 * 1.3)), f * 3.2), t60), 0.004, 0.06),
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
