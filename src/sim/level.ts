// Генератор карты: замок → холмы двумя кольцами → тропы → украшения → проверка. moveCost: 2 тропа, 3 трава, 255 холм или замок.
import { rng } from '../core/anim';
import { Field } from './field';
import { RANGE_STEP } from './numbers';
import { plainMission } from './migrate';
import { CASTLE, CRAG, LEVEL_V, type Cell, type Gate, type Hill, type LayerName, type Level } from './schema';
export const LAYERS: LayerName[] = ['height', 'ground', 'moveCost', 'rock', 'build', 'decor'];
export const PATH = 2;
export const GRASS = 3;
export const FORD = 4;
export const SWAMP = 6;
const SIZE = 48;
/** Радиус вершины без учёта мест и ширина одной ступени склона. */
const CORE = 1.25;
const SLOPE = 1.05;
/** Ближний холм: место башни не дальше стольких клеток от замка. */
const NEAR = 11;
/** Дальность, с которой проверяем, видны ли дороги с холмов. */
const SIGHT = 4.2;
const SPARE = 2;
interface Plan {
  x: number;
  z: number;
  height: number;
  slots: number;
  /** Вытянутость и поворот. */
  long: number;
  turn: number;
  crag?: boolean;
}

/** Карта по зерну. Не прошла проверку — следующая попытка, после двадцати — запасная. */
export function makeLevel(seed: number, lesson = false): Level {
  for (let k = 0; k < 20; k++) {
    const R = rng((seed * 7919 + k * 104729 + 13) >>> 0),
      l = carve(seed, sketch(R, lesson), R, lesson);
    if (!faults(l).length) return l;
  }
  return spare(seed);
}
/** Запасная карта: заведомо годное зерно, проверено тестом. */
export function spare(seed: number): Level {
  const R = rng(SPARE),
    l = carve(seed, sketch(R), R);
  l.fallback = true;
  return l;
}

/** Черновик: где стоят холмы. Ближние — по кругу вокруг замка, дальние стерегут дороги. */
function sketch(R: () => number, lesson = false): Plan[] {
  const m = SIZE / 2,
    out: Plan[] = [],
    turn = R() * Math.PI * 2,
    radius = (p: Plan) => (CORE + p.slots * 0.3) * p.long + (p.height - 1) * (p.crag ? 0.6 : SLOPE) + 0.35,
    ring = (n: number, r0: number, r1: number, jitter: number, start: number, make: () => Omit<Plan, 'x' | 'z'>) => {
      for (let k = 0; k < n; k++)
        for (let attempt = 0; attempt < 14; attempt++) {
          const a = start + ((k + (R() - 0.5) * jitter) / n) * Math.PI * 2,
            r = r0 + R() * (r1 - r0),
            p: Plan = { ...make(), x: m + Math.cos(a) * r, z: m + Math.sin(a) * r },
            own = radius(p);
          // от замка — кольцо в две клетки, между холмами — проход, у ворот — простор
          if (Math.max(Math.abs(p.x - m - 0.5), Math.abs(p.z - m - 0.5)) - own < 4.3) continue;
          if (Math.min(p.x, p.z, SIZE - p.x, SIZE - p.z) < own + 1.5) continue;
          if (out.some(q => Math.hypot(p.x - q.x, p.z - q.z) < own + radius(q) + 2.2)) continue;
          if (
            [
              [m, 0],
              [m, SIZE],
              [0, m],
              [SIZE, m],
            ].some(([x, z]) => Math.hypot(p.x - x, p.z - z) < own + 4.5)
          )
            continue;
          out.push(p);
          break;
        }
    };
  // черновик ведущего: один-два утёса среди ближних холмов
  if (!lesson) ring(2, 9, 12.5, 0.9, turn + 0.8, () => ({ height: CRAG, slots: 0, long: 1 + R() * 0.8, turn: R() * Math.PI, crag: true }));
  ring(R() < 0.55 ? 4 : 5, 7.2, 9.8, 0.35, turn, () => ({
    height: R() < 0.55 ? 1 : 2,
    slots: 1 + Math.floor(R() * 2.7),
    long: 1 + R() * 0.45,
    turn: R() * Math.PI,
  }));
  ring(5 + Math.floor(R() * 3), 14, 19.5, 0.8, turn + 0.5, () => ({
    height: 1 + Math.floor(R() * 3),
    slots: 1 + Math.floor(R() * R() * 4),
    long: 1 + R() * 0.4,
    turn: R() * Math.PI,
  }));
  return out;
}

function carve(seed: number, plan: Plan[], R: () => number, lesson = false): Level {
  const S = SIZE,
    m = S >> 1,
    layers = Object.fromEntries(LAYERS.map(n => [n, new Uint8Array(S * S)])) as Level['layers'],
    { height, ground, moveCost, rock, build, decor } = layers,
    castle = { x: m, z: m },
    i = (x: number, z: number) => z * S + x,
    cheb = (x: number, z: number) => Math.max(Math.abs(x - m), Math.abs(z - m)),
    hills: Hill[] = [];
  for (const p of plan) {
    const core = CORE + p.slots * 0.3,
      cells: Cell[] = [],
      tops: Cell[] = [],
      ph = R() * 6,
      c = Math.cos(p.turn),
      s = Math.sin(p.turn);
    for (let z = 1; z < S - 1; z++)
      for (let x = 1; x < S - 1; x++) {
        const dx = x + 0.5 - p.x,
          dz = z + 0.5 - p.z,
          u = (dx * c + dz * s) / p.long,
          v = dz * c - dx * s,
          a = Math.atan2(v, u),
          d = Math.hypot(u, v) + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 5 - ph),
          h = Math.min(p.height, p.height - Math.ceil(Math.max(0, d - core) / (p.crag ? 0.6 : SLOPE)));
        if (h < 1 || height[i(x, z)] || cheb(x, z) <= (CASTLE >> 1) + 1) continue;
        height[i(x, z)] = h;
        cells.push({ x, z });
        if (h === p.height) tops.push({ x, z });
      }
    // площадки: не вплотную, чтобы башни и лучи читались; сперва ближе к замку
    const slots: Cell[] = [];
    tops.sort((a, b) => Math.hypot(a.x - m, a.z - m) - Math.hypot(b.x - m, b.z - m));
    for (const t of tops)
      if (slots.length < p.slots && !slots.some(q => Math.max(Math.abs(q.x - t.x), Math.abs(q.z - t.z)) < 2)) slots.push(t);
    if (cells.length) hills.push({ cells, slots, height: p.height, crag: !!p.crag });
  }
  // черновик ведущего: пруд и два болота на свободном месте
  if (!lesson)
    for (const kind of [2, 3, 3]) {
      const a = R() * Math.PI * 2,
        r = 9 + R() * 7,
        px = m + Math.cos(a) * r,
        pz = m + Math.sin(a) * r,
        w = 2.2 + R() * 1.6;
      for (let z = 3; z < S - 3; z++)
        for (let x = 3; x < S - 3; x++)
          if (!height[i(x, z)] && !ground[i(x, z)] && cheb(x, z) > 5 && Math.hypot(x - px, z - pz) + Math.sin(x * 1.7 + z) * 0.5 < w) ground[i(x, z)] = kind;
    }
  for (let z = 0; z < S; z++)
    for (let x = 0; x < S; x++) {
      const k = i(x, z),
        d = cheb(x, z),
        edge = Math.min(x, z, S - 1 - x, S - 1 - z) < 3;
      moveCost[k] = height[k] || d <= CASTLE >> 1 || ground[k] === 2 ? 255 : ground[k] === 3 ? SWAMP : ground[k] === 4 ? FORD : GRASS;
      build[k] = height[k] || edge || ground[k] > 1 || d <= (CASTLE >> 1) + 1 ? 0 : 1;
      if (d <= (CASTLE >> 1) + 1) ground[k] = 1;
      if (height[k] >= 3) rock[k] = 1;
    }
  for (const h of hills) for (const c of h.slots) build[i(c.x, c.z)] = 2;
  const gates: Gate[] = [
      { cell: { x: m, z: 0 }, side: 'n' },
      { cell: { x: S - 1, z: m }, side: 'e' },
      { cell: { x: m, z: S - 1 }, side: 's' },
      { cell: { x: 0, z: m }, side: 'w' },
    ],
    level: Level = { version: LEVEL_V, seed, size: S, layers, castle, hills, gates, mission: { ...plainMission(), lesson }, fallback: false };
  // тропы протоптаны там, где и правда ближе всего идти
  const f = new Field(level);
  f.build([]);
  for (const g of gates) for (let k = i(g.cell.x, g.cell.z), n = 0; k >= 0 && n < 200; k = f.next[k], n++) if (ground[k] < 2) moveCost[k] = PATH;
  // украшения: рощи у края, редкие кусты и валуны в поле, одна-две кучки руин
  const groves = Array.from({ length: 9 }, () => {
      const a = R() * Math.PI * 2,
        r = 19 + R() * 6;
      return { x: m + Math.cos(a) * r, z: m + Math.sin(a) * r, r: 2 + R() * 3 };
    }),
    ruins = Array.from({ length: 2 }, () => {
      const a = R() * Math.PI * 2,
        r = 10 + R() * 8;
      return { x: m + Math.cos(a) * r, z: m + Math.sin(a) * r };
    });
  const shades = (x: number, z: number) =>
    hills.some(h => h.slots.some(c => x - c.x >= 0 && z - c.z >= 0 && x - c.x <= 3 && z - c.z <= 3 && Math.abs(x - c.x - (z - c.z)) <= 1));
  for (let z = 0; z < S; z++)
    for (let x = 0; x < S; x++) {
      const k = i(x, z),
        r = R(),
        r2 = R();
      if (moveCost[k] === PATH || build[k] === 2 || ground[k] > 1 || cheb(x, z) <= (CASTLE >> 1) + 2) continue;
      const rim = Math.min(x, z, S - 1 - x, S - 1 - z),
        grove = Math.max(rim < 2 ? 0.45 : 0, ...groves.map(g => 0.75 * (1 - Math.hypot(x - g.x, z - g.z) / g.r)));
      if (!height[k] && ruins.some(q => Math.hypot(x - q.x, z - q.z) < 1.8) && r < 0.45) decor[k] = 4;
      else if (r < grove && !height[k]) decor[k] = r2 < 0.7 ? 1 : r2 < 0.85 ? 3 : 2;
      else if (height[k]) decor[k] = r < 0.1 ? 2 : r < 0.18 ? 3 : 0;
      else if (r < 0.055) decor[k] = r2 < 0.35 ? 2 : 3;
      if (decor[k] === 1 && shades(x, z)) decor[k] = 3;
    }
  return level;
}

/** Что с картой не так; пусто — годится. */
export function faults(l: Level): string[] {
  const bad: string[] = [],
    S = l.size,
    { height, build } = l.layers,
    c = l.castle,
    h = (x: number, z: number) => (x < 0 || z < 0 || x >= S || z >= S ? 0 : height[z * S + x]),
    slots = l.hills.flatMap(q => q.slots),
    near = slots.filter(q => Math.hypot(q.x - c.x, q.z - c.z) <= NEAR);
  if (l.hills.length < 8) bad.push('мало холмов');
  if (slots.length < 10 || slots.length > 20) bad.push(`мест ${slots.length}`);
  if (near.length < 4) bad.push(`ближних мест ${near.length}`);
  // ближние места хотя бы с трёх сторон замка
  if (new Set(near.map(q => Math.floor((Math.atan2(q.z - c.z, q.x - c.x) / Math.PI + 1) * 1.999))).size < 3)
    bad.push('ближние холмы с одной стороны');
  for (const q of slots) {
    const own = h(q.x, q.z);
    if (build[q.z * S + q.x] !== 2 || !own) bad.push('место не на вершине');
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++) if (Math.abs(a - b) <= 1 && h(q.x + a, q.z + b) > own) bad.push('место закрыто холмом');
  }
  for (const q of l.hills) if (!q.slots.length && !q.crag) bad.push('холм без места');
  for (let z = c.z - 3; z <= c.z + 3; z++) for (let x = c.x - 3; x <= c.x + 3; x++) if (h(x, z)) bad.push('холм у стены');
  const f = new Field(l);
  f.build([]);
  for (const g of l.gates) {
    let len = 0;
    const road: number[] = [];
    let k = g.cell.z * S + g.cell.x;
    if (!isFinite(f.dist[k])) {
      bad.push('нет пути');
      continue;
    }
    while (f.next[k] >= 0 && len < 200) {
      const n = f.next[k];
      road.push(n);
      len += n % S !== k % S && ((n / S) | 0) !== ((k / S) | 0) ? 1.414 : 1;
      k = n;
    }
    // дорогу, которую не видно ни с одного холма, новичку не удержать
    const seen = l.hills
      .flatMap(q =>
        q.slots.map(a => road.filter(i => Math.hypot((i % S) - a.x, ((i / S) | 0) - a.z) <= SIGHT + q.height * RANGE_STEP).length),
      )
      .sort((a, b) => b - a);
    if ((seen[0] ?? 0) + (seen[1] ?? 0) < 8) bad.push(`дорога ${g.side} не прикрыта холмами`);
    if (len > 34) bad.push(`путь ${len.toFixed(0)} клеток`);
  }
  // замкнутых впадин нет: из любой открытой клетки можно дойти
  for (let k = 0; k < S * S; k++) if (f.open[k] && !isFinite(f.dist[k])) return [...bad, 'впадина'];
  return bad;
}
