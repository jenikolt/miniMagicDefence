// Таблица материалов по именам. Цвета — palette.json, рисунок — shade.ts.
import * as THREE from 'three';
import pal from './palette.json';
import type { MatName, Mats } from '../core/types';
import type { Look } from './glsl-model';
import { ArtMaterial } from './shade';
const GLOW: Partial<Record<MatName, number>> = { window: 1.15, mana: 1.15, spark: 1.2, flame: 1.3, frost: 1.05, gale: 1.05, ray: 1.1, depth: 1.75 };
const LOOKS: Partial<Record<MatName | 'brick', Look>> = {
  stone: 'masonry', stoneDark: 'masonry', stoneLight: 'masonry', brick: 'masonry', roof: 'roof', wood: 'wood', woodDark: 'wood', bark: 'wood', iron: 'metal', gold: 'metal',
  cloth: 'cloth', leaf: 'foliage', leafDark: 'foliage', moss: 'foliage', rock: 'rock', mana: 'gem', spark: 'gem', flame: 'gem', frost: 'gem', gale: 'wind', ray: 'gem', depth: 'ember',
};
export const color = (n: keyof typeof pal) => new THREE.Color(pal[n]);
export function createMats(): Mats {
  const map = new Map<MatName, THREE.Material>(),
    make = (n: MatName) => {
      const c = color(n in pal ? n : 'grey'),
        g = GLOW[n];
      return new ArtMaterial({ name: n, color: g ? c.clone().multiplyScalar(0.3) : c, emissive: g ? c : 0, emissiveIntensity: g ?? 0 }, LOOKS[n]);
    };
  return {
    get(n) {
      let m = map.get(n);
      if (!m) map.set(n, (m = make(n)));
      return m;
    },
    glowing(n) {
      const material = make(n),
        base = GLOW[n] ?? 1;
      let v = 1;
      return {
        material,
        glow: {
          get value() {
            return v;
          },
          set value(k: number) {
            v = k;
            material.emissiveIntensity = base * (0.1 + 0.9 * k);
          },
        },
      };
    },
  };
}
