// Сетка земли. Верх клетки лежит ровно на groundY, обрыв неровный, но отступает только внутрь своей клетки.
// Каждая ступень L — своя кромка вокруг области «высота ≥ L»; нависающие друг над другом кромки отступают по STEP_IN на ступень.
import * as THREE from 'three';
import pal from '../art/palette.json';
import { RISE } from '../core/layout';
import { lerp } from '../core/anim';
import { hash, noise, SUB, type Land } from './land';
const STEP_IN = 0.1;
/** Стороны клетки: наружу (nx, nz) и вершины по обходу, видимые сверху против часовой. */
const EDGES = [
  { nx: 1, nz: 0, a: [1, 1], b: [1, 0] },
  { nx: 0, nz: -1, a: [1, 0], b: [0, 0] },
  { nx: -1, nz: 0, a: [0, 0], b: [0, 1] },
  { nx: 0, nz: 1, a: [0, 1], b: [1, 1] },
] as const;
type V3 = [number, number, number];
type RGB = readonly [number, number, number];
export const rgb = (n: string, spare = n): RGB => {
  const all = pal as Record<string, string>,
    c = new THREE.Color(all[n] ?? all[spare]);
  return [c.r, c.g, c.b];
};
/** Чем дальше за краем, тем темнее. */
export const dim = (l: Land, x: number, z: number) => 1 - 0.62 * Math.min(1, Math.max(l.back(x, z) / 13, l.front(x, z) / 8));

/** Две сетки: холмы карты отбрасывают тень, ровная земля и край — нет (иначе проход теней рисует их зря). */
export function buildTerrain(l: Land) {
  const bufs = [0, 1].map(() => ({ P: [] as number[], N: [] as number[], C: [] as number[], K: [] as number[] }));
  let { P, N, C, K } = bufs[0];
  const
    grass = rgb('grass'),
    dark = rgb('grassDark'),
    dirt = rgb('dirt'),
    stone = rgb('stoneDark'),
    cliff = rgb('cliff'),
    rock = rgb('crag', 'stoneDark'),
    water = rgb('water', 'roof'),
    mud = rgb('mud', 'soot'),
    ford = rgb('ford', 'iron'),
    /** Цвет вида kind; patch 0..1 — пятно темнее. */
    paint = (k: number, patch: number): RGB =>
      k === 1 ? mix(stone, dark, 0.12 * patch) : k === 2 ? mix(dirt, stone, 0.35) : k === 4 ? mix(dirt, dark, 0.25 + 0.3 * patch) : k === 5 ? water : k === 6 ? mud : k === 7 ? ford : mix(grass, dark, patch),
    tri = (a: V3, b: V3, c: V3, ca: RGB, cb: RGB, cc: RGB, ka: number, kb: number, kc: number, kind: number, up = false) => {
      let nx = 0, ny = 1, nz = 0;
      if (!up) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        nx = uy * vz - uz * vy;
        ny = uz * vx - ux * vz;
        nz = ux * vy - uy * vx;
        const q = Math.hypot(nx, ny, nz);
        if (q < 1e-7) return;
        nx /= q;
        ny /= q;
        nz /= q;
      }
      P.push(...a, ...b, ...c);
      N.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      C.push(ca[0] * ka, ca[1] * ka, ca[2] * ka, cb[0] * kb, cb[1] * kb, cb[2] * kb, cc[0] * kc, cc[1] * kc, cc[2] * kc);
      K.push(kind, kind, kind);
    },
    mix = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
    /** У места для башни кромка почти не отступает: площадка целая. */
    firm = (vx: number, vz: number) => {
      for (let i = -1; i <= 0; i++) for (let j = -1; j <= 0; j++) if (l.layer('build', vx + i, vz + j) === 2 || l.crest(vx + i, vz + j)) return 0.3;
      return 1;
    },
    /** Сдвиг вершины сетки на кромке ступени L со стороны клетки (cx, cz). */
    corner = (L: number, vx: number, vz: number, cx: number, cz: number, top: boolean): [number, number] => {
      const sx = cx < vx ? -1 : 1,
        sz = cz < vz ? -1 : 1,
        near = l.h(cx - sx, cz) >= L,
        side = l.h(cx, cz - sz) >= L,
        opp = l.h(cx - sx, cz - sz) >= L && (near || side);
      if (near && side && opp) return [0, 0];
      let dx = 0, dz = 0;
      if (!near) dx += sx, dz -= sz;
      if (!side) dx -= sx, dz += sz;
      if (!opp) dx += sx, dz += sz;
      let k = 0;
      const low = Math.min(l.h(vx, vz), l.h(vx - 1, vz), l.h(vx, vz - 1), l.h(vx - 1, vz - 1));
      k = Math.max(0, L - 1 - low);
      const a = (STEP_IN * k + (top ? 0.03 + 0.09 * hash(vx, vz, L + 40) : 0.03) + (!near && !side ? 0.06 : 0)) * firm(vx, vz);
      return [Math.sign(dx) * a, Math.sign(dz) * a];
    },
    /** Точки кромки вдоль стороны e клетки: от a к b, четыре отрезка (за краем карты два). */
    rim = (L: number, x: number, z: number, e: (typeof EDGES)[number], top: boolean, y: number): V3[] => {
      const out: V3[] = [],
        nh = l.h(x + e.nx, z + e.nz),
        f = l.layer('build', x, z) === 2 || l.crest(x, z) ? 0.3 : 1,
        m = l.inside(x, z) ? 4 : 2,
        ax = x + e.a[0], az = z + e.a[1], bx = x + e.b[0], bz = z + e.b[1];
      let [dx, dz] = corner(L, ax, az, x, z, top);
      out.push([ax + dx, y, az + dz]);
      for (let i = 1; i < m; i++) {
        const t = i / m + (hash(ax * 3 + i, az * 3 + e.nx, 11) - 0.5) * 0.13,
          px = lerp(ax, bx, t), pz = lerp(az, bz, t),
          a = (STEP_IN * Math.max(0, L - 1 - nh) + 0.03 + (top ? 0.1 * hash(px, pz, L + 17) : 0)) * f;
        out.push([px - e.nx * a, y, pz - e.nz * a]);
      }
      [dx, dz] = corner(L, bx, bz, x, z, top);
      out.push([bx + dx, y, bz + dz]);
      return out;
    };

  // ——— ровные трава, вода и болото без перепадов: квадраты до 4×4 клеток
  const side = l.hi - l.lo,
    id = (x: number, z: number) => (z - l.lo) * side + x - l.lo,
    plain = new Uint8Array(side * side),
    gone = (x: number, z: number) => l.front(x + 0.5, z + 0.5) > 7.5 || l.back(x + 0.5, z + 0.5) > 11.8;
  for (let z = l.lo; z < l.hi; z++)
    for (let x = l.lo; x < l.hi; x++) {
      const h = l.h(x, z);
      let ok = !gone(x, z) && l.layer('build', x, z) !== 2;
      for (let j = -1; ok && j <= 1; j++) for (let i = -1; i <= 1; i++) if (l.h(x + i, z + j) < h) ok = false;
      const wet = l.ground(x, z) > 1 ? l.ground(x, z) + 3 : 0;
      if (ok && h === 0 && !wet) for (let j = 0; ok && j < SUB; j++) for (let i = 0; i < SUB; i++) if (l.kind(x + (i + 0.5) / SUB, z + (j + 0.5) / SUB)) ok = false;
      // 1 + вид; у скалы вид тот же, что у травы, но цвет свой — её не объединяем
      plain[id(x, z)] = ok && !l.crag(x, z) ? 1 + wet : 0;
    }
  const done = new Uint8Array(side * side);
  for (const m of [4, 2])
    for (let z = l.lo; z + m <= l.hi; z += m)
      for (let x = l.lo; x + m <= l.hi; x += m) {
        const h = l.h(x, z),
          sort = plain[id(x, z)];
        let ok = sort > 0;
        for (let j = 0; ok && j < m; j++) for (let i = 0; i < m; i++) if (plain[id(x + i, z + j)] !== sort || done[id(x + i, z + j)] || l.h(x + i, z + j) !== h || l.inside(x + i, z + j) !== l.inside(x, z)) ok = false;
        if (!ok) continue;
        for (let j = 0; j < m; j++) done.fill(1, id(x, z + j), id(x, z + j) + m);
        const y = h * RISE,
          kind = sort - 1,
          c = paint(kind, noise(x * 0.21, z * 0.21, 2) * 0.8),
          k = (a: number, b: number) => dim(l, a, b) * (1 + h * 0.09),
          p: V3[] = [[x, y, z], [x, y, z + m], [x + m, y, z + m], [x + m, y, z]],
          q = p.map(v => k(v[0], v[2]));
        tri(p[0], p[1], p[2], c, c, c, q[0], q[1], q[2], kind, true);
        tri(p[0], p[2], p[3], c, c, c, q[0], q[2], q[3], kind, true);
      }

  for (let z = l.lo; z < l.hi; z++)
    for (let x = l.lo; x < l.hi; x++) {
      if (done[id(x, z)] || gone(x, z)) continue; // объединено или уже в сплошном тумане
      const h = l.h(x, z),
        cx = x + 0.5,
        cz = z + 0.5,
        far = dim(l, cx, cz),
        out = !l.inside(x, z),
        slot = l.layer('build', x, z) === 2,
        crag = l.crag(x, z),
        wet = l.ground(x, z) === 2;
      ({ P, N, C, K } = bufs[!out && h > 0 ? 1 : 0]);
      let low = h; // самый низкий сосед: до него под клеткой видны нижние ступени
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) low = Math.min(low, l.h(x + i, z + j));
      const patch = noise(cx * 0.21, cz * 0.21, 2) * 0.75 + hash(x, z, 1) * 0.25;
      // ——— верх: своя ступень и полоски нижних у подножия
      for (let L = h; L >= low; L--) {
        const y = L * RISE,
          light = far * (1 + L * 0.09),
          cut = EDGES.map(e => l.h(x + e.nx, z + e.nz) < L),
          ragged = L > low;
        if (L === h && !slot && !ragged && h === 0) {
          // ровная земля: мелкая сетка там, где проходят тропа и мостовая
          const ks: number[] = [];
          for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) ks.push(l.kind(x + (i + 0.5) / SUB, z + (j + 0.5) / SUB));
          const quad = (x0: number, z0: number, x1: number, z1: number, k: number) => {
            const c = paint(k, patch), a: V3 = [x0, y, z0], b: V3 = [x0, y, z1], d: V3 = [x1, y, z1], e: V3 = [x1, y, z0];
            tri(a, b, d, c, c, c, light, light, light, k, true);
            tri(a, d, e, c, c, c, light, light, light, k, true);
          };
          if (ks.every(k => k === ks[0])) quad(x, z, x + 1, z + 1, ks[0]);
          else
            // жадные прямоугольники одного вида
            for (let j = 0; j < SUB; j++)
              for (let i = 0; i < SUB; i++) {
                const k = ks[j * SUB + i];
                if (k < 0) continue;
                let a = i + 1, b = j + 1;
                while (a < SUB && ks[j * SUB + a] === k) a++;
                while (b < SUB && ks.slice(b * SUB + i, b * SUB + a).every(q => q === k)) b++;
                for (let q = j; q < b; q++) ks.fill(-1, q * SUB + i, q * SUB + a);
                quad(x + i / SUB, z + j / SUB, x + a / SUB, z + b / SUB, k);
              }
          continue;
        }
        const kind = L === h && slot ? 2 : L === h && wet ? 5 : L === 0 && l.kind(cx, cz) === 4 ? 4 : 0,
          c = crag && L > 0 && kind !== 2 ? rock : paint(kind, patch),
          ring: { p: V3; k: number }[] = [];
        EDGES.forEach((e, i) => {
          // кромка светлее: край холма читается с первого взгляда
          if (cut[i]) for (const p of rim(L, x, z, e, true, y).slice(0, -1)) ring.push({ p, k: light * 1.3 });
          else {
            const vx = x + e.a[0], vz = z + e.a[1], [dx, dz] = corner(L, vx, vz, x, z, true);
            ring.push({ p: [vx + dx, y, vz + dz], k: dx || dz ? light * 1.3 : light });
          }
        });
        const mid: V3 = [cx, y, cz];
        ring.forEach((a, i) => {
          const b = ring[(i + 1) % ring.length];
          tri(mid, a.p, b.p, c, c, c, light, a.k, b.k, kind, true);
        });
      }
      // ——— обрывы: грани к зрителю кусками, задние — одной полосой, ради теней
      for (const e of EDGES) {
        const nh = l.h(x + e.nx, z + e.nz),
          seen = e.nx + e.nz > 0,
          fall = wet && l.ground(x + e.nx, z + e.nz) === 2, // река сходит уступом
          face = fall ? water : crag ? rock : cliff,
          kind = fall ? 5 : 3;
        if (out && !seen) continue;
        for (let L = h; L > nh; L--) {
          const y1 = L * RISE,
            y0 = y1 - RISE,
            bot = rim(L, x, z, e, false, y0),
            top = rim(L, x, z, e, true, y1),
            rows: V3[][] = [bot];
          if (seen)
            for (const r of out ? (l.back(cx, cz) > 5 || l.front(cx, cz) > 3 ? [] : [1]) : [1, 2])
              rows.push(
                bot.map((b, i) => {
                  const t = top[i],
                    q = hash(b[0], b[2], L * 5 + r),
                    // нижний ряд выпирает, верхний уже у кромки: получается уступ
                    g = r === 1 ? q * 0.45 : 0.55 + q * 0.45;
                  return [lerp(b[0], t[0], g), y0 + RISE * (r === 1 ? 0.26 + 0.2 * hash(b[2], b[0], L + r) : 0.62 + 0.2 * hash(b[2], b[0], L + r)), lerp(b[2], t[2], g)];
                }),
              );
          rows.push(top);
          for (let r = 0; r + 1 < rows.length; r++)
            for (let i = 0; i + 1 < bot.length; i++) {
              const a = rows[r][i], b = rows[r][i + 1], d = rows[r + 1][i + 1], c = rows[r + 1][i],
                s = far * (0.78 + 0.4 * hash(a[0], a[2], r + L * 3)),
                k0 = s * lerp(0.8, 1.12, r / rows.length),
                k1 = s * lerp(0.8, 1.12, (r + 1) / rows.length);
              tri(a, b, d, face, face, face, k0, k0, k1, kind);
              tri(a, d, c, face, face, face, k0, k1, k1, kind);
            }
        }
      }
    }
  const [flat, hills] = bufs.map(b => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(b.C, 3));
    geo.setAttribute('kind', new THREE.Float32BufferAttribute(b.K, 1));
    return geo;
  });
  return { flat, hills };
}
