// Лицо карты: чем она особенна. Определяется по самим матрицам, поэтому работает и для сохранённых карт.
import { type Level } from './schema';
export type Face = 'open' | 'river' | 'lakes' | 'swamp' | 'crags';
export interface Traits {
  face: Face;
  crags: number;
  water: number;
  swamp: number;
  /** Сколько отдельных бродов. */
  fords: number;
}
const known = new WeakMap<Level, Traits>();
export function traits(l: Level): Traits {
  let t = known.get(l);
  if (!t) {
    const S = l.size,
      g = l.layers.ground,
      crags = l.hills.filter(h => h.crag).length,
      seen = new Uint8Array(S * S);
    let water = 0,
      swamp = 0,
      fords = 0,
      edge = 0;
    for (let i = 0; i < S * S; i++) {
      const x = i % S,
        z = (i / S) | 0;
      if (g[i] === 2) {
        water++;
        if (!x || !z || x === S - 1 || z === S - 1) edge++;
      } else if (g[i] === 3) swamp++;
      else if (g[i] === 4 && !seen[i]) {
        fords++;
        const wait = [i];
        seen[i] = 1;
        while (wait.length) {
          const k = wait.pop()!;
          for (const d of [1, -1, S, -S]) {
            const n = k + d;
            if (n >= 0 && n < S * S && g[n] === 4 && !seen[n] && Math.abs((n % S) - (k % S)) < 2) {
              seen[n] = 1;
              wait.push(n);
            }
          }
        }
      }
    }
    const face: Face = crags > 2 ? 'crags' : edge > 3 ? 'river' : water > 60 ? 'lakes' : swamp > 100 ? 'swamp' : 'open';
    known.set(l, (t = { face, crags, water, swamp, fords }));
  }
  return t;
}
