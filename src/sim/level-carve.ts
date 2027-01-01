// Из замысла в матрицы: земля → утёсы → ближние холмы → дальние у настоящих дорог → тропы → украшения.
import { Field } from './field';
import { type Mound, type Plan } from './level-plan';
import { crestOf } from './migrate';
import { CASTLE, CRAG, LEVEL_V, type Cell, type Hill, type LayerName, type Level } from './schema';
export const LAYERS: LayerName[] = ['height', 'ground', 'moveCost', 'rock', 'build', 'decor'];
/** moveCost: 2 тропа, 3 трава, 4 брод, 6 болото, 255 — холм, вода, замок. */
export const PATH = 2;
const GRASS = 3,
  FORD = 4,
  SWAMP = 6;
/** Радиус вершины без учёта мест и ширина одной ступени склона. */
const CORE = 1.25,
  SLOPE = 1.05,
  STEEP = 0.5,
  RING = (CASTLE >> 1) + 1,
  frame = (S: number) => {
    const M = S / 2;
    return { M, id: (x: number, z: number) => z * S + x, cheb: (x: number, z: number) => Math.max(Math.abs(x - M), Math.abs(z - M)) };
  };

const core = (p: Mound) => CORE + p.slots * 0.3,
  /** Полуширина вершины в направлении a: холм — овал, вытянутый в long раз по turn. */
  spread = (p: Mound, a: number) => core(p) * Math.hypot(p.long * Math.cos(a - p.turn), Math.sin(a - p.turn)),
  slope = (p: Mound) => (p.height - 1) * (p.crag ? STEEP : SLOPE) + 0.35,
  reach = (p: Mound, a: number) => spread(p, a) + slope(p),
  radius = (p: Mound) => core(p) * p.long + slope(p);
/** Во сколько клеток по экрану вниз преграда высотой h прячет то, что стоит на высоте y (единицы, не ступени). */
export const hides = (h: number, y: number) => (h - y) * 1.225;

export function carve(seed: number, plan: Plan, R: () => number): Level {
  const S = plan.size,
    { M, id, cheb } = frame(S),
    layers = Object.fromEntries(LAYERS.map(n => [n, new Uint8Array(S * S)])) as Level['layers'],
    { height, ground, moveCost, rock, build } = layers,
    hills: Hill[] = [],
    mounds: Mound[] = [],
    level: Level = {
      version: LEVEL_V,
      seed,
      size: S,
      layers,
      castle: { x: M, z: M },
      hills,
      gates: plan.gates,
      mission: plan.mission,
      fallback: false,
    };
  for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) ground[id(x, z)] = cheb(x, z) <= RING ? 1 : plan.soil(x, z);

  /** Поле путей после последнего roads(). */
  let field: Field | null = null;
  const wet = (x: number, z: number, r: number) => {
      for (let b = Math.max(0, Math.floor(z - r)); b <= Math.min(S - 1, z + r); b++)
        for (let a = Math.max(0, Math.floor(x - r)); a <= Math.min(S - 1, x + r); a++) {
          const g = ground[id(a, b)];
          if ((g === 2 || g === 4) && Math.hypot(a + 0.5 - x, b + 0.5 - z) < r) return true;
        }
      return false;
    },
    /** Прямая из замка к точке проходит через утёс. */
    shaded = (x: number, z: number) =>
      mounds.some(q => {
        if (!q.crag) return false;
        const l = Math.hypot(x - M, z - M),
          t = ((q.x - M) * (x - M) + (q.z - M) * (z - M)) / l;
        return (
          t > 0 && t < l && Math.abs((q.x - M) * (z - M) - (q.z - M) * (x - M)) / l < spread(q, Math.atan2(z - M, x - M) + Math.PI / 2)
        );
      }),
    /** Утёс front заслоняет от зрителя точку на высоте y. */
    covers = (front: Mound, x: number, z: number, y: number, r: number) => {
      const a = (front.x - x + front.z - z) / 2,
        side = Math.abs(front.x - x - (front.z - z)) / 1.414;
      return a > 0 && side < spread(front, -Math.PI / 4) + r && a - spread(front, Math.PI / 4) / 1.414 < hides(3.9, y);
    },
    /** Свободно ли место: замок, край, соседи, вода, входы. gap — проход до соседних холмов. */
    fits = (p: Mound, gap: number, friend?: Mound) => {
      const own = radius(p),
        clash = (q: Mound) => {
          const a = Math.atan2(q.z - p.z, q.x - p.x);
          return Math.hypot(p.x - q.x, p.z - q.z) < reach(p, a) + reach(q, a) + (q === friend ? -0.4 : gap);
        };
      if (Math.max(Math.abs(p.x - M - 0.5) - reach(p, 0), Math.abs(p.z - M - 0.5) - reach(p, Math.PI / 2)) < 4.3) return false;
      if (Math.min(p.x, p.z, S - p.x, S - p.z) < own + 1.5) return false;
      if (mounds.some(clash)) return false;
      if (plan.gates.some(g => Math.hypot(p.x - g.cell.x, p.z - g.cell.z) < own + 4)) return false;
      if (wet(p.x, p.z, own + 0.2)) return false;
      if (p.crag) {
        if (plan.gates.some(g => covers(p, g.cell.x, g.cell.z, 0, 1.5))) return false;
        return !mounds.some(q => !q.crag && covers(p, q.x, q.z, q.height * 0.7, 1.2));
      }
      // за замком площадку закрыл бы источник
      const back = (M + 0.5 - p.x + M + 0.5 - p.z) / 2;
      if (back > 0 && Math.abs(p.x - p.z) < 5 && back < hides(4.6, p.height * 0.7) + 2) return false;
      return !mounds.some(q => q.crag && covers(q, p.x, p.z, p.height * 0.7, 1.2));
    },
    raise = (p: Mound) => {
      const cap = core(p),
        cells: Cell[] = [],
        tops: Cell[] = [],
        ph = R() * 6,
        c = Math.cos(p.turn),
        s = Math.sin(p.turn),
        far = Math.ceil(radius(p)) + 2;
      for (let z = Math.max(1, Math.floor(p.z) - far); z < Math.min(S - 1, p.z + far); z++)
        for (let x = Math.max(1, Math.floor(p.x) - far); x < Math.min(S - 1, p.x + far); x++) {
          const dx = x + 0.5 - p.x,
            dz = z + 0.5 - p.z,
            u = (dx * c + dz * s) / p.long,
            v = dz * c - dx * s,
            a = Math.atan2(v, u),
            d = Math.hypot(u, v) + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 5 - ph),
            h = Math.min(p.height, p.height - Math.ceil(Math.max(0, d - cap) / (p.crag ? STEEP : SLOPE))),
            k = id(x, z);
          if (h < 1 || height[k] || ground[k] === 2 || ground[k] === 4 || cheb(x, z) <= RING) continue;
          height[k] = h;
          ground[k] = 0;
          cells.push({ x, z });
          if (h === p.height) tops.push({ x, z });
        }
      // площадки: не вплотную, чтобы башни и лучи читались; сперва ближе к замку
      const slots: Cell[] = [];
      tops.sort((a, b) => Math.hypot(a.x - M, a.z - M) - Math.hypot(b.x - M, b.z - M));
      for (const t of tops)
        if (slots.length < p.slots && !slots.some(q => Math.max(Math.abs(q.x - t.x), Math.abs(q.z - t.z)) < 2)) slots.push(t);
      mounds.push(p);
      if (cells.length) hills.push({ cells, slots, height: p.height, crag: p.crag, crest: p.crag ? crestOf(cells, height, S) : null });
    },
    roads = () => {
      for (let i = 0; i < S * S; i++) {
        const g = ground[i];
        moveCost[i] = height[i] || g === 2 || cheb(i % S, (i / S) | 0) < RING ? 255 : g === 3 ? SWAMP : g === 4 ? FORD : GRASS;
      }
      const f = new Field(level);
      f.build([], false);
      field = f;
      return plan.gates.map(g => {
        const out: number[] = [];
        for (let k = id(g.cell.x, g.cell.z); k >= 0 && out.length < 200; k = f.next[k]) out.push(k);
        return out;
      });
    };

  // утёсы: кольцом; за каждым, если зрителю видно, хороший холм в тени
  const cliffs = () => {
    const start = R() * Math.PI * 2;
    for (let k = 0; k < plan.crags; k++)
      for (let t = 0; t < 60; t++) {
        const a = start + ((k + (R() - 0.5) * (0.7 + t * 0.03)) / plan.crags) * Math.PI * 2,
          r = plan.cragAt[0] + R() * (plan.cragAt[1] - plan.cragAt[0]),
          p: Mound = {
            x: M + Math.cos(a) * r,
            z: M + Math.sin(a) * r,
            height: CRAG,
            slots: 0,
            long: plan.face === 'crags' ? 1.7 + R() * 0.8 : 1.1 + R() * 0.7,
            turn: a + Math.PI / 2 + (R() - 0.5) * 0.8,
            crag: true,
          };
        if (!fits(p, 2)) continue;
        raise(p);
        if (k > 3) break;
        for (let j = 0; j < 14; j++) {
          const own: Mound = {
              x: 0,
              z: 0,
              height: R() < 0.6 ? 2 : 3,
              slots: 2 + Math.floor(R() * 2),
              long: 1 + R() * 0.3,
              turn: R() * 3,
              crag: false,
            },
            d = radius(own) + CORE + 3 * STEEP + R() * 1.6,
            b = a + (R() - 0.5) * 0.35;
          own.x = p.x + Math.cos(b) * d;
          own.z = p.z + Math.sin(b) * d;
          if (!shaded(own.x, own.z) || !fits(own, 2.2, p)) continue;
          raise(own);
          break;
        }
        break;
      }
  };
  // ближние холмы: кругом, на свету
  const inner = () => {
    const ring = R() < 0.55 ? 4 : 5,
      turn = R() * Math.PI * 2;
    for (let k = 0; k < ring; k++)
      for (let t = 0; t < 22; t++) {
        const a = turn + ((k + (R() - 0.5) * (0.35 + t * 0.04)) / ring) * Math.PI * 2,
          r = plan.near[0] + R() * (plan.near[1] - plan.near[0]),
          p: Mound = {
            x: M + Math.cos(a) * r,
            z: M + Math.sin(a) * r,
            height: R() < plan.tall ? 2 : 1,
            slots: 1 + Math.floor(R() * 2.7),
            long: 1 + R() * 0.45,
            turn: R() * Math.PI,
            crag: false,
          };
        if (shaded(p.x, p.z) || !fits(p, 2.2)) continue;
        raise(p);
        break;
      }
  };
  // каждый следующий встаёт туда, где дальше всего от остальных: пустых углов не остаётся
  const evenly = (count: number, crag: boolean) => {
    for (let k = 0; k < count; k++) {
      let best: Mound | null = null,
        top = 0;
      for (let t = 0, ok = 0; t < 90 && ok < 14; t++) {
        const p: Mound = {
            x: 5 + R() * (S - 10),
            z: 5 + R() * (S - 10),
            height: crag ? CRAG : R() < plan.tall ? 2 + Math.floor(R() * 1.5) : 1,
            slots: crag ? 0 : 1 + Math.floor(R() * 2.6),
            long: 1 + R() * (crag ? 0.9 : 0.4),
            turn: R() * Math.PI,
            crag,
          },
          home = Math.hypot(p.x - M, p.z - M);
        // стартовому месту нужны и холмы рядом, и чистое небо
        if (crag && home < 10) continue;
        if (!fits(p, crag ? 3 : 2)) continue;
        ok++;
        const gap = Math.min(99, ...mounds.filter(q => q.crag === crag).map(q => Math.hypot(p.x - q.x, p.z - q.z)));
        if (gap > top) [top, best] = [gap, p];
      }
      if (best) raise(best);
    }
  };
  // скальный венец стоит снаружи ближних холмов, одинокий утёс — где угодно
  if (plan.even) (evenly(plan.crags, true), inner(), evenly(plan.even - mounds.filter(q => !q.crag).length, false));
  else if (plan.face === 'crags') (inner(), cliffs());
  else (cliffs(), inner());
  // дальние стерегут настоящие дороги: по одному на вход, остальные — где придётся
  const ways = roads();
  for (let k = 0; !plan.even && k < Math.max(plan.far, ways.length); k++)
    for (let t = 0; t < 22; t++) {
      const p: Mound = {
          x: 0,
          z: 0,
          height: R() < plan.tall ? 2 + Math.floor(R() * 2) : 1,
          slots: 1 + Math.floor(R() * R() * 4),
          long: 1 + R() * 0.4,
          turn: R() * Math.PI,
          crag: false,
        },
        way = ways[k];
      if (way && t < 16) {
        const c = way[Math.floor(way.length * (0.25 + R() * 0.4))] ?? way[0],
          a = R() * Math.PI * 2,
          d = radius(p) + 0.8 + R();
        p.x = (c % S) + 0.5 + Math.cos(a) * d;
        p.z = ((c / S) | 0) + 0.5 + Math.sin(a) * d;
      } else {
        const a = R() * Math.PI * 2,
          r = 14 + R() * 5.5;
        p.x = M + Math.cos(a) * r;
        p.z = M + Math.sin(a) * r;
      }
      if (Math.hypot(p.x - M, p.z - M) < 12 || !fits(p, 2.2)) continue;
      // в скалах сторожевые холмы прячутся за утёсами
      if (plan.face === 'crags' && t < 12 && !shaded(p.x, p.z)) continue;
      raise(p);
      break;
    }

  // тропы протоптаны там, где и правда ближе всего идти
  const paths = roads();
  pockets(field!, moveCost);
  for (const w of paths) for (const k of w) if (ground[k] < 2) moveCost[k] = PATH;
  for (let z = 0; z < S; z++)
    for (let x = 0; x < S; x++) {
      const k = id(x, z),
        edge = Math.min(x, z, S - 1 - x, S - 1 - z) < 3;
      build[k] = height[k] || edge || ground[k] > 1 || cheb(x, z) <= RING ? 0 : 1;
      if (height[k] >= 3) rock[k] = 1;
    }
  for (const h of hills) for (const c of h.slots) build[id(c.x, c.z)] = 2;
  dress(level, R, !!plan.even);
  return level;
}

/** Закутки между холмами, куда нет дороги: в маленькие просто никто не ходит, большие забракует проверка. */
function pockets(f: Field, moveCost: Uint8Array) {
  const lost: number[] = [];
  for (let k = 0; k < moveCost.length; k++) if (f.open[k] && !isFinite(f.dist[k])) lost.push(k);
  if (lost.length <= 24) for (const k of lost) moveCost[k] = 255;
}

/** Украшения: рощи у края, кусты и валуны в поле, руины, камыш на болоте и у воды, скалы на утёсах. */
function dress(l: Level, R: () => number, even: boolean) {
  const S = l.size,
    { M, id, cheb } = frame(S),
    far = (a: number, b: number) => (even ? 7 + R() * (S / 2 - 3) : a + R() * b),
    { height, ground, moveCost, build, decor } = l.layers,
    groves = Array.from({ length: even ? 20 : 9 }, () => {
      const a = R() * Math.PI * 2,
        r = far(19, 6);
      return { x: M + Math.cos(a) * r, z: M + Math.sin(a) * r, r: 2 + R() * 3 };
    }),
    ruins = Array.from({ length: even ? 5 : 2 }, () => {
      const a = R() * Math.PI * 2,
        r = far(10, 8);
      return { x: M + Math.cos(a) * r, z: M + Math.sin(a) * r };
    }),
    shades = (x: number, z: number) =>
      l.hills.some(h =>
        h.slots.some(c => x - c.x >= 0 && z - c.z >= 0 && x - c.x <= 3 && z - c.z <= 3 && Math.abs(x - c.x - (z - c.z)) <= 1),
      ) || l.gates.some(g => x >= g.cell.x && z >= g.cell.z && x - g.cell.x <= 3 && z - g.cell.z <= 3);
  for (let z = 0; z < S; z++)
    for (let x = 0; x < S; x++) {
      const k = id(x, z),
        r = R(),
        r2 = R(),
        round = [k - 1, k + 1, k - S, k + S];
      if (height[k] === CRAG) {
        // темя утёса ровное: туда встаёт призма
        if (l.hills.some(h => h.crest && h.crest.x === x && h.crest.z === z)) continue;
        if (r < 0.25 || round.some(i => (height[i] ?? 0) < CRAG)) decor[k] = 6;
        continue;
      }
      if (moveCost[k] === PATH || build[k] === 2 || ground[k] === 2 || ground[k] === 4 || cheb(x, z) <= RING + 1) continue;
      if (ground[k] === 3 ? r < 0.24 : !height[k] && r < 0.3 && round.some(i => ground[i] === 2 || ground[i] === 3)) decor[k] = 5;
      if (decor[k] || ground[k] === 3) continue;
      const rim = Math.min(x, z, S - 1 - x, S - 1 - z),
        grove = Math.max(rim < 2 ? 0.45 : 0, ...groves.map(g => 0.75 * (1 - Math.hypot(x - g.x, z - g.z) / g.r)));
      if (!height[k] && ruins.some(q => Math.hypot(x - q.x, z - q.z) < 1.8) && r < 0.45) decor[k] = 4;
      else if (r < grove && !height[k]) decor[k] = r2 < 0.7 ? 1 : r2 < 0.85 ? 3 : 2;
      else if (height[k]) decor[k] = r < 0.1 ? 2 : r < 0.18 ? 3 : 0;
      else if (r < 0.055) decor[k] = r2 < 0.35 ? 2 : 3;
      if (decor[k] === 1 && shades(x, z)) decor[k] = 3;
    }
}
