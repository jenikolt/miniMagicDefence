// Синтез инструментов музыки в чистом JS: шум через управляемый фильтр, затухающие моды, тоны. Без Web Audio — поэтому работает и в node-тестах.
import { rng } from '../core/anim';
export type Rnd = () => number;
export type Samples = Float32Array<ArrayBuffer>;
/** Заготовка звука. */
export interface Take {
  d: Samples;
  r: Rnd;
  sr: number;
}
/** Мода: частота Гц, время спада на 60 дБ, сила. */
export type Mode = [f: number, t60: number, a: number];
const TAU = Math.PI * 2;
export const take = (sec: number, seed: number, sr = 32000): Take => ({
  d: new Float32Array(Math.round(sec * sr)),
  r: rng(seed),
  sr,
});
export const db = (x: number) => 10 ** (x / 20);

export interface Hiss {
  at?: number;
  /** Длина целиком; без неё — шесть постоянных спада. */
  dur?: number;
  /** Нарастание, с. */
  a?: number;
  /** Постоянная спада, с; без неё звук держится до конца dur. */
  d?: number;
  /** Плавный конец, с. */
  rel?: number;
  /** Сила — среднеквадратичная, от полосы не зависит. */
  g: number;
  t?: 'bp' | 'lp' | 'hp';
  f: number;
  /** Частота в конце. */
  to?: number;
  q?: number;
  /** Дрожание громкости во времени. */
  mod?: (t: number) => number;
}
/** Шум через фильтр переменного состояния: частота может плыть. */
export function hiss(s: Take, o: Hiss) {
  const { d, r, sr } = s,
    dur = o.dur ?? (o.a ?? 0.001) + (o.d ?? 0.1) * 6,
    n = Math.round(dur * sr),
    i0 = Math.round((o.at ?? 0) * sr),
    type = o.t ?? 'bp',
    k = 1 / (o.q ?? 0.7),
    top = sr * 0.45,
    fm = Math.min(top, Math.sqrt(o.f * (o.to ?? o.f))),
    ny = sr / 2,
    band = type === 'bp' ? Math.min(0.9, (1.57 * fm * k) / ny) : type === 'lp' ? Math.min(1, (1.2 * fm) / ny) : Math.max(0.1, 1 - fm / ny),
    g = o.g / (0.577 * Math.sqrt(band)),
    na = Math.max(1, (o.a ?? 0.001) * sr),
    nr = Math.max(1, (o.rel ?? Math.min(0.02, dur * 0.3)) * sr),
    fall = o.d ? Math.exp(-1 / (o.d * sr)) : 1,
    step = o.to ? Math.log(o.to / o.f) / n : 0,
    mod = o.mod;
  let e = 1,
    m = 1,
    s1 = 0,
    s2 = 0,
    a1 = 0,
    a2 = 0,
    a3 = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) {
      if (i === 0 || step) {
        const w = Math.tan((Math.PI * Math.min(top, o.f * Math.exp(step * i))) / sr);
        a1 = 1 / (1 + w * (w + k));
        a2 = w * a1;
        a3 = w * a2;
      }
      if (mod) m = mod(i / sr);
    }
    const j = i0 + i;
    if (j >= d.length) break;
    const x = r() * 2 - 1,
      v3 = x - s2,
      v1 = a1 * s1 + a2 * v3,
      v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    const y = type === 'bp' ? v1 * k : type === 'lp' ? v2 : x - k * v1 - v2,
      up = i < na ? i / na : 1,
      dn = n - i < nr ? (n - i) / nr : 1;
    d[j] += y * g * e * m * up * dn;
    e *= fall;
  }
}
/** Удар по телу с набором мод. ms — время контакта: мягкая колотушка не возбуждает верх. */
export function modes(s: Take, list: Mode[], g: number, at = 0, ms = 0.05) {
  const { d, sr } = s,
    i0 = Math.round(at * sr),
    len = d.length;
  for (const [f, t60, a] of list) {
    if (f > sr * 0.42 || f < 15) continue;
    const amp = a * g * Math.exp(-((f * ms * 0.0016) ** 2));
    if (Math.abs(amp) < 1e-5) continue;
    const w = (TAU * f) / sr,
      q = Math.exp(-6.9 / (t60 * sr)),
      c = 2 * q * Math.cos(w),
      qq = q * q;
    const n = Math.min(Math.round(t60 * 1.25 * sr), len - i0);
    let y1 = 0,
      y0 = amp * Math.sin(w) * q;
    for (let i = 0; i < n; i++) {
      d[i0 + i] += y1;
      const y = c * y0 - qq * y1;
      y1 = y0;
      y0 = y;
    }
  }
}
export interface Tone {
  at?: number;
  dur: number;
  g: number;
  /** Частота: число, пара «от — до» или функция времени. */
  f: number | [number, number] | ((t: number) => number);
  /** Силы гармоник, с первой. */
  h?: number[];
  a?: number;
  d?: number;
  rel?: number;
  mod?: (t: number) => number;
}
const TN = 2048,
  tables = new Map<string, Float32Array>();
/** Один период с заданными гармониками. */
function wave(h: number[]) {
  const key = h.join();
  let t = tables.get(key);
  if (!t) {
    t = new Float32Array(TN + 1);
    for (let i = 0; i <= TN; i++) for (let q = 0; q < h.length; q++) t[i] += h[q] * Math.sin((i / TN) * TAU * (q + 1));
    tables.set(key, t);
  }
  return t;
}
/** Тон с гармониками: моторы, сигналы, голос робота. */
export function tone(s: Take, o: Tone) {
  const { d, sr } = s,
    n = Math.round(o.dur * sr),
    i0 = Math.round((o.at ?? 0) * sr),
    h = wave(o.h ?? [1]),
    na = Math.max(1, (o.a ?? 0.005) * sr),
    nr = Math.max(1, (o.rel ?? Math.min(0.03, o.dur * 0.3)) * sr),
    fall = o.d ? Math.exp(-1 / (o.d * sr)) : 1,
    f = o.f,
    at = typeof f === 'number' ? () => f : typeof f === 'function' ? f : (t: number) => f[0] * (f[1] / f[0]) ** (t / o.dur);
  let ph = 0,
    e = 1,
    m = 1,
    w = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) {
      w = (TN * at(i / sr)) / sr;
      if (o.mod) m = o.mod(i / sr);
    }
    const j = i0 + i;
    if (j >= d.length) break;
    ph += w;
    if (ph >= TN) ph -= TN;
    const q = ph | 0,
      y = h[q] + (h[q + 1] - h[q]) * (ph - q);
    const up = i < na ? 0.5 - 0.5 * Math.cos((Math.PI * i) / na) : 1,
      dn = n - i < nr ? 0.5 - 0.5 * Math.cos((Math.PI * (n - i)) / nr) : 1;
    d[j] += y * o.g * e * m * up * dn;
    e *= fall;
  }
}
/** Громкость на слух, дБ: срез низа, подъём верха. Петля — среднее, удар — самое громкое окно 60 мс. */
export function loud(d: Float32Array, sr: number, whole = false) {
  const h = Math.exp((-TAU * 130) / sr),
    l = 1 - Math.exp((-TAU * 1800) / sr),
    win = whole ? d.length : Math.min(d.length, Math.round(sr * 0.06));
  let lo = 0,
    px = 0,
    hp = 0,
    e = 0,
    best = 0;
  for (let i = 0; i < d.length; i++) {
    hp = h * (hp + d[i] - px);
    px = d[i];
    lo += (hp - lo) * l;
    const y = hp + 0.55 * (hp - lo);
    e += y * y;
    if ((i + 1) % win === 0 || i === d.length - 1) {
      best = Math.max(best, e / win);
      e = 0;
    }
  }
  return 10 * Math.log10(best + 1e-12);
}
/** Длинный звук обрабатывается кусками по столько отсчётов. */
const PART = 15000;
/** Чистовая обработка: постоянная составляющая долой, громкость к lv, мягкий потолок, края в ноль. */
export function* finish(s: Take, lv: number): Generator<void> {
  const { d, sr } = s,
    n = d.length,
    h = Math.exp((-TAU * 26) / sr);
  let px = 0,
    y = 0;
  for (let i = 0; i < n; i++) {
    const x = d[i];
    y = h * (y + x - px);
    px = x;
    d[i] = y;
  }
  yield;
  const g = db(lv - loud(d, sr)),
    a = Math.min(n, Math.round(sr * 0.0004)),
    z = Math.min(n, Math.round(sr * 0.014));
  yield;
  for (let i = 0; i < n; i++) {
    if (i % PART === PART - 1) yield;
    let v = d[i] * g;
    v = v / Math.sqrt(Math.sqrt(1 + (v / 0.92) ** 4));
    if (i < a) v *= i / a;
    if (n - 1 - i < z) v *= 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / z);
    d[i] = v;
  }
}
/** Звук и его громкость. make может отдавать управление между слоями: выпечка идёт мелкими порциями. */
export interface Recipe {
  sec: number;
  /** Громкость на слух, дБ. */
  lv: number;
  sr?: number;
  make(s: Take): void | Generator<void>;
}
/** Тишина в хвосте занимает память зря: режем там, где слышать уже нечего. */
function trim(s: Take) {
  const { d, sr } = s;
  let p = 0,
    end = d.length;
  for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
  while (end > 1 && Math.abs(d[end - 1]) < p * 0.0012) end--;
  end += Math.round(sr * 0.02);
  if (end < d.length * 0.94) s.d = d.slice(0, end);
}
export function* cook(o: Recipe, seed: number): Generator<void, Take> {
  const s = take(o.sec, seed, o.sr),
    g = o.make(s);
  if (g) yield* g;
  yield;
  trim(s);
  yield* finish(s, o.lv);
  return s;
}
