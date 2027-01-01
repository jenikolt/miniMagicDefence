// Ядро дорог (wasm/paths.rs) против прямолинейного эталона на JS: расстояния, следующие клетки и взгляд вперёд — до последнего знака. Эталон живёт только здесь.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rules } from './bots.mjs';
const file = await rules(`gd-paths-wasm-${process.pid}`), M = await import(pathToFileURL(file).href);
rmSync(file, { force: true });
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
/** Дейкстра с кучей и взгляд по прямой: порядок равных клеток тот же, что в ядре. */
function plain({ size: S, cost, open, tower }, seeds, price, from) {
  const dist = new Float32Array(S * S).fill(Infinity), next = new Int16Array(S * S).fill(-1), aim = new Int16Array(S * S), hk = [], hv = [],
    free = i => open[i] === 1 && !tower[i],
    push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  seeds.forEach((i, q) => { if ((from?.[q] ?? 0) < dist[i]) { dist[i] = from?.[q] ?? 0; push(dist[i], i); } });
  while (hk.length) {
    const k = hk[0], v = hv[0], lk = hk.pop(), lv = hv.pop(), n = hk.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= lk) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = lk; hv[i] = lv; }
    if (k > dist[v]) continue;
    const x = v % S, z = (v / S) | 0, here = cost[v] + (tower[v] ? price : 0);
    for (let d = 0; d < 8; d++) {
      const a = x + DX[d], b = z + DZ[d], u = b * S + a;
      if (a < 0 || b < 0 || a >= S || b >= S || !open[u] || (d > 3 && (!free(z * S + a) || !free(b * S + x)))) continue;
      const w = dist[v] + ((here + cost[u] + (tower[u] ? price : 0)) / 2) * (d > 3 ? 1.414 : 1);
      if (w < dist[u] - 1e-4) { dist[u] = w; next[u] = v; push(dist[u], u); }
    }
  }
  const clear = (a, b) => {
    const ax = (a % S) + 0.5, az = ((a / S) | 0) + 0.5, dx = (b % S) + 0.5 - ax, dz = ((b / S) | 0) + 0.5 - az, l = Math.hypot(dx, dz) || 1, n = Math.ceil(l * 3), px = (-dz / l) * 0.35, pz = (dx / l) * 0.35;
    for (let k = 1; k <= n; k++) { const x = ax + (dx * k) / n, z = az + (dz * k) / n; if (!free(((z + pz) | 0) * S + ((x + px) | 0)) || !free(((z - pz) | 0) * S + ((x - px) | 0))) return false; }
    return true;
  };
  for (let i = 0; i < S * S; i++) { let to = next[i]; if (to >= 0 && !tower[to]) for (let k = 0; k < 5; k++) { const n = next[to]; if (n < 0 || !clear(i, n)) break; to = n; } aim[i] = to; }
  return { dist, next, aim };
}
const R = s => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
function same(p, seeds, from, name) {
  M.spread(p, seeds, 30, true, from);
  const q = plain(p, seeds, 30, from);
  for (const k of ['dist', 'next', 'aim']) for (let i = 0; i < p.size ** 2; i++) if (!Object.is(p[k][i], q[k][i])) assert.fail(`${name}: ${k} в клетке ${i}: ядро ${p[k][i]}, эталон ${q[k][i]}`);
}
test('ядро дорог совпадает с эталоном на настоящих картах с башнями', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const l = M.makeLevel(seed * 37), f = new M.Field(l), r = R(seed), towers = [];
    for (let id = 1; id < 12; id++) { const x = (r() * 48) | 0, z = (r() * 48) | 0; if (l.layers.build[z * 48 + x] === 1) towers.push({ id, cell: { x, z }, hill: false }); }
    f.build(towers);
    const seeds = [];
    for (let i = 0; i < 2304; i++) if (f.dist[i] === 0) seeds.push(i);
    same(f, seeds, undefined, `карта ${seed * 37}`);
  }
});
test('и на случайных полях: дробные цены, истоки с расстоянием, карта 96×96', () => {
  for (let k = 0; k < 24; k++) {
    const size = k % 3 ? 48 : 96, n = size * size, r = R(k + 500), p = { size, cost: new Float32Array(n), open: new Uint8Array(n), tower: new Int32Array(n), dist: new Float32Array(n), next: new Int16Array(n), aim: new Int16Array(n) };
    for (let i = 0; i < n; i++) { const x = i % size, z = (i / size) | 0, rim = !x || !z || x === size - 1 || z === size - 1; p.open[i] = !rim && r() > 0.22 ? 1 : 0; p.cost[i] = 1 + r() * 4; p.tower[i] = r() < 0.02 ? i + 1 : 0; }
    const seeds = [], from = [];
    while (seeds.length < 1 + k) { const i = (r() * n) | 0; if (p.open[i]) { seeds.push(i); from.push(r() * 3); } }
    same(p, seeds, from, `поле ${k}`);
  }
});
test('без взгляда вперёд остальное то же, слишком большая карта — понятная ошибка', () => {
  const f = new M.Field(M.makeLevel(9)), g = new M.Field(f.level);
  f.build([]);
  g.build([], false);
  assert.deepEqual(g.dist, f.dist);
  assert.deepEqual(g.next, f.next);
  assert.throws(() => M.spread({ size: 200 }, [0], 30, false), /не помещается/);
});
